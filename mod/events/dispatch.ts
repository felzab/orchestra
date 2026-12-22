// The start of an agent: the `Agent` call, its spawn, and each request of its loop.
import type {
  AgentSpawnInput,
  AgentStatus,
  AgentSpawnResult,
  EngineInterface,
  ToolCallInput,
  ToolCallResult,
  TurnStepInput,
} from 'claude-code'
import { StepFailed } from '../core/fault.ts'
import { findOpenSession } from '../core/holder.ts'
import { findJob, typeOf, type Job } from '../core/jobs.ts'
import { modelOf, strongestAllows } from '../core/model.ts'
import {
  briefFile,
  messagesFile,
  scratchFolder,
  sessionCacheFolder,
  startedFile,
  workFile,
  workFolder,
} from '../core/paths.ts'
import { succeedsIn } from '../core/order.ts'
import { promptFiles, promptOf } from '../core/prompt.ts'
import { asHelper, asWork, type Helper, type Session, type Started } from '../core/records.ts'
import { timeAt } from '../core/time.ts'
import type { DispatchHold, GoingOn, JsonValue, Refusal, Scope, Written } from '../core/types.ts'
import { findStarted, hasEnded, hasStarted, isName, noteStarted, recordFile } from '../io/agents.ts'
import { readSettings } from '../io/config.ts'
import { look } from '../io/holder.ts'
import { logLine } from '../io/log.ts'
import { spellPath } from '../io/workspace.ts'
import { closeEntry, type NewEntry, type Opened, openEntry, readOpen } from '../io/ledger.ts'
import { changeJson, type Created, createText, readJson, readText, removeFile, writeJson } from '../io/store.ts'
import { endUnwritten } from '../io/work.ts'
import { type Asking, passes, refuse, type Run, withUnsaved } from '../ops/do.ts'
import { markReportFault } from '../ops/report.ts'
import { briefTexts } from '../text/brief.ts'
import { messageTexts } from '../text/messages.ts'
import { endTexts } from '../text/report.ts'
import { dispatchRefusals, dispatchSteps, holdTexts, limitError, unclaimed } from '../text/dispatch.ts'
import { takeoverStrings } from '../text/takeover.ts'
import { makeScope, scopeFor } from './session.ts'

/** Orchestra's three agent types, as the `Agent` call names them. A call of any other type passes as it was made. */
const ownTypes = new Set(['orchestra:writer', 'orchestra:runner', 'orchestra:reviewer'])

/** The tool's name, which stands for the dispatch in a refusal, a pass and the log's line on either. */
const tool = 'Agent'

/**
 * The fields an ordered dispatch keeps of the call: Claude Code's own beside the tool's arguments, the three that `brief`
 * gives besides the prompt and the isolation, and whether the coordinator waits for the agent. Any other, such as `cwd`,
 * would move the agent from where its type says it works. The prompt, model, effort and isolation are the order's.
 */
const kept = [
  'tool',
  'tool_use_id',
  'agentId',
  'requestMeta',
  'subagent_type',
  'name',
  'description',
  'run_in_background',
]

/**
 * A dispatch on its way to its spawn, by the call's `tool_use_id`, which the spawn carries as its own: what the spawn
 * writes once Claude Code gives the agent's id.
 */
interface Sending {
  readonly scope: Scope
  /** The work's folder. */
  readonly folder: string
  /** All of the entry of `started/` but what the spawn gives: the id, and the type a hook may have changed. */
  readonly started: Omit<Started, 'agentId' | 'type'>
  /** The main checkout, under which Claude Code makes the agent's tree, or `null` where the agent gets none. */
  readonly treeRoot: string | null
}

const sendings = new Map<string, Sending>()

/**
 * The calls whose agent has started, each with the spawn's writes and its last look at the holds, settled whether they
 * went through or not: the call knows by it that a failure it answers with is not the start's, answers once the record
 * holds the agent's id, and says besides where the agent was stopped as it started.
 */
const spawned = new Map<string, Promise<string | null>>()

/**
 * Whether the call's agent has started, once the spawn's writes are done, with the sentence the call's result says
 * besides, or `null` for none. The call is forgotten.
 */
async function takeSpawned(id: string): Promise<{ readonly note: string | null } | null> {
  const writes = spawned.get(id)
  if (writes === undefined) return null
  spawned.delete(id)
  return { note: await writes }
}

/**
 * The call as it was made, but that an agent of orchestra's runs on the model and effort its definition names: for a call
 * that a refusal's pass lets through, and for one that goes on past a fault of the handler. Any other agent's call is
 * given back as it is.
 */
export function onDefinition<E extends ToolCallInput>(e: E): E {
  const fields = e as unknown as Readonly<Record<string, unknown>>
  if (typeof fields.subagent_type !== 'string' || !ownTypes.has(fields.subagent_type)) return e
  const left = Object.entries(fields).filter(([field]) => field !== 'model' && field !== 'effort')
  return Object.fromEntries(left) as unknown as E
}

/**
 * The answer to an `Agent` call. A call of orchestra's own types, in a conversation that holds a live session, finds its
 * order by its `name`, and goes on by `goOn` with the prompt, model, effort and isolation the order calls for. Where an
 * entry of `holds` holds it, or Claude Code's limit on agents at once, it waits in the ledger instead. Each path that lets
 * the call through calls `goOn` once, and a refusal never.
 */
export async function answerAgentCall<E extends ToolCallInput>(
  $: EngineInterface,
  e: E,
  run: GoingOn<E, ToolCallResult>,
  holds: readonly DispatchHold[],
): Promise<ToolCallResult> {
  const fields = e as unknown as Readonly<Record<string, unknown>>
  const type = typeof fields.subagent_type === 'string' ? fields.subagent_type : ''
  if (!ownTypes.has(type)) return run.goOn(e)
  const scope = await makeScope($, run)
  run.know(scope)
  // Orchestra's agents belong to orchestra's sessions alone: elsewhere the call is the person's own.
  const live = await findLiveSession($, scope)
  if (live === null) {
    // A conversation that lost the folder starts no agent of orchestra's until the person takes it back.
    if (await isTakenFrom($, scope)) return { deny: takeoverStrings.noAgent }
    // A stop stands for the work's session, whichever conversation holds the folder. No ledger can be written from here,
    // so the answer says that nothing waits.
    const name = typeof fields.name === 'string' && isName(fields.name) ? fields.name : null
    const held = await findHold(holds, scope, name ?? '')
    if (held === null) return run.goOn(e)
    const entry = dispatchEntry(name, name ?? type, held.trigger, false)
    return { deny: await holdBack($, scope, entry, { ...held, who: name ?? type }) }
  }

  const agentId = e.agentId ?? null
  const call: Asking = {
    ...scope,
    caller: agentId === null ? 'coordinator' : 'agent',
    agentId,
    input: {},
    origin: null,
  }
  const unsaved: string[] = []
  const deny = async (refusal: Refusal): Promise<ToolCallResult> => ({
    deny: withUnsaved(unsaved, await refuse($, tool, call, refusal, unsaved, live.work)).text,
  })
  const name = typeof fields.name === 'string' && isName(fields.name) ? fields.name : null
  // Two agents would write one record, so neither `override` nor `unchecked` passes this.
  if (name !== null && (await hasStarted($, live.folder, name))) return deny(standing(dispatchRefusals.started(name)))
  /** A call with no order of its own, or of another type than its order's, which `override` and `unchecked` pass. */
  const unordered = async (reason: string): Promise<ToolCallResult> => {
    const refusal: Refusal = { reason, instead: null, isPassable: true }
    if (!(await passes($, tool, call, [refusal], unsaved, live.work))) return deny(refusal)
    // A pass is the person's yes to the refusal, and lifts no hold: such an agent too waits in the ledger.
    const held = await findHold(holds, scope, name ?? '')
    if (held !== null) {
      const who = name ?? type
      return { deny: await holdBack($, scope, dispatchEntry(name, who, held.trigger, false), { ...held, who }) }
    }
    // Passed, it goes on as it was made, with no record, on the model and effort its definition names.
    return withContext(await run.goOn(onDefinition(e)), unsaved)
  }
  if (name === null) return unordered(dispatchRefusals.noName)
  const order = await readOrder($, live.folder, name)
  if (order === null) return unordered(dispatchRefusals.noOrder(name, briefFile(live.folder, name)))
  const ordered = `orchestra:${typeOf(order.job)}`
  if (ordered !== type) return unordered(dispatchRefusals.otherType(name, ordered, type))

  const settings = await readSettings($, scope)
  const isPlanSession = live.session.name === `${live.work}-plan`
  // `brief` gives the call `model: "fable"` where the entry let the job have the strongest model. The person may have
  // lowered the entry since, so it is asked again here.
  const isStrongest = fields.model === 'fable'
  if (isStrongest && !strongestAllows(settings.layers, order.job, isPlanSession)) {
    const { value } = settings.inForce.strongestModelFor
    return deny(standing(dispatchRefusals.strongest(JSON.stringify(value), order.job)))
  }
  const held = await findHold(holds, scope, name)
  if (held !== null) {
    return { deny: await holdBack($, scope, dispatchEntry(name, name, held.trigger, true), { ...held, who: name }) }
  }
  const { model, effort } = modelOf(settings.layers, isStrongest)
  const prompt = await promptFor($, scope, { order, isPlanSession, path: briefFile(live.folder, name) })
  const treeRoot = await treeRootFor($, scope, order.job)
  const rewritten = {
    ...Object.fromEntries(Object.entries(fields).filter(([field]) => kept.includes(field))),
    prompt,
    model,
    effort,
    ...(treeRoot === null ? {} : { isolation: 'worktree' }),
  }

  const { claimed, sending, path } = await claimRecord($, scope, live, { name, type, order, treeRoot })
  if (claimed.kind === 'taken') return deny(standing(dispatchRefusals.started(name)))
  if (claimed.kind !== 'written') return { deny: unclaimed(name, reasonOf(claimed)) }

  const id = e.tool_use_id
  sendings.set(id, sending)
  /**
   * Where the agent did not start, its name is free again and no record says it was sent out. With a signal of its own,
   * since the call may have been abandoned, which aborts the handler's.
   */
  const release = async (): Promise<void> => {
    const removed = await removeFile($, { ...scope, signal: new AbortController().signal }, path)
    failOn([removed], dispatchSteps.release)
  }
  let result: ToolCallResult
  try {
    result = await run.goOn(rewritten as unknown as E)
  } catch (error) {
    if ((await takeSpawned(id)) === null) await release()
    throw error
  } finally {
    sendings.delete(id)
  }
  const taken = await takeSpawned(id)
  if (taken !== null) return taken.note === null ? result : withContext(result, [taken.note])
  // No agent started for the call, however it was answered: the spawn of one that did comes before the call's answer.
  await release()
  if (result.isError !== true || !(result.text ?? '').startsWith(limitError)) return result
  const opened = await enter($, scope, dispatchEntry(name, name, 'slot', true))
  return {
    deny: opened?.kind === 'opened' ? holdTexts.slot(name, opened.id) : holdTexts.unrecorded(name, reasonOf(opened)),
  }
}

/**
 * Closes each open entry of the work that held back the agent of this name, since the agent has started now: each of the
 * kind `dispatch` at its dispatch, whatever it waited for, and where a message started it again, the entry of each held
 * message that its messages file keeps with the very text that started it. Another held message stays open, as does
 * another agent's entry and a question. The agent has started, so a close that cannot be written, or a ledger line or a
 * messages file that cannot be read, is thrown as one fault, and the start stands.
 */
async function closeWaiting(
  $: EngineInterface,
  scope: Scope,
  { work, name, message }: { readonly work: string; readonly name: string; readonly message?: string },
): Promise<void> {
  const { items, unreadable } = await readOpen($, scope, work)
  const path = messagesFile(workFolder(scope.place.roots, work), name)
  const kept = message === undefined ? null : await readText($, path)
  if (kept?.kind === 'unreadable') throw new StepFailed(dispatchSteps.closeWaiting, new Error(kept.file.cause))
  const carried = new Set(
    (kept?.kind === 'found' ? messagesOf(kept.value) : [])
      .filter(({ text }) => text === message)
      .map(({ at }) => holdTexts.message(name, path, at)),
  )
  const waiting = items.filter(
    (entry) =>
      entry.agent === name &&
      (message === undefined ? entry.kind === 'dispatch' : entry.kind === 'message' && carried.has(entry.text)),
  )
  const evidence = holdTexts.started(name, timeAt(await $.clock.now()))
  const closed: Written[] = []
  for (const { id } of waiting) {
    const written = await closeEntry($, scope, id, 'started', evidence, work)
    if (written !== null) closed.push(written)
  }
  const [shut] = unreadable
  if (shut !== undefined) throw new StepFailed(dispatchSteps.closeWaiting, new Error(shut.cause))
  failOn(closed, dispatchSteps.closeWaiting)
}

/**
 * The main checkout, under which Claude Code makes the tree of an agent on this job, or `null` where the agent gets
 * none. Whether the folder has git is Claude Code's answer to `vcs.detect`, as `brief` asks it. That is no promise that
 * Claude Code can make the tree: after git is set up within a session it still refuses, while `vcs.detect` answers git
 * (docs/platform.md, "What makes Claude Code see new git"). In a linked worktree the tree lies under the main checkout
 * (docs/platform.md, D24), which the same answer names as `mainRoot`.
 */
async function treeRootFor($: EngineInterface, scope: Scope, job: Job): Promise<string | null> {
  const { workspace } = scope.place
  const copy = await $.vcs.detect({ path: workspace })
  const agentType = typeOf(job)
  const hasTree = copy?.vcs === 'git' && (agentType === 'writer' || (agentType === 'runner' && job !== 'research'))
  if (!hasTree) return null
  const { root, mainRoot } = copy
  return mainRoot === null || mainRoot === root ? workspace : spellPath($, mainRoot)
}

/**
 * Makes the record of an ordered agent as dispatched, only where none stands, so that of two calls of one name at once
 * one alone goes on, and gives what its spawn then writes.
 */
async function claimRecord(
  $: EngineInterface,
  scope: Scope,
  live: Live,
  {
    name,
    type,
    order,
    treeRoot,
  }: { readonly name: string; readonly type: string; readonly order: OrderRead; readonly treeRoot: string | null },
): Promise<{ readonly claimed: Created; readonly sending: Sending; readonly path: string }> {
  const dispatchedAt = timeAt(await $.clock.now())
  const { roots, workspace, conversation } = scope.place
  const session = live.session.name
  const scratch = scratchFolder(sessionCacheFolder(roots, live.work, session), name)
  const record: Helper = {
    name,
    session,
    state: 'dispatched',
    report: null,
    agentId: null,
    type,
    job: order.job,
    item: order.item,
    tree: null,
    branch: null,
    rounds: 1,
    dispatchedAt,
    lastEventAt: null,
    // Named before the folder is made, by the agent itself or by its set-up.
    created: [{ kind: 'scratch', path: scratch }],
    succeeds: order.succeeds,
    isSentBack: false,
  }
  const path = recordFile(live.folder, name)
  const claimed = await createText($, scope, path, `${JSON.stringify(record, null, 2)}\n`)
  const started = { workspace, work: live.work, name, session, conversation, dispatchedAt }
  return { claimed, sending: { scope, folder: live.folder, started, treeRoot }, path }
}

/**
 * Each message a messages file holds, in its order, with the time its heading opens with (`messageTexts.heading`). Each
 * stands below its heading between two fences of the same run of backticks, longer than any run in the text
 * (`recordMessage` in mod/io/messages.ts).
 */
function messagesOf(file: string): readonly { readonly at: string; readonly text: string }[] {
  return [...file.matchAll(/^## (\S+) · [^\n]*\n\n(`{3,})\n([\s\S]*?)\n\2$/gm)].map(([, at = '', , text = '']) => ({
    at,
    text,
  }))
}

/** A refusal that neither `override` nor `unchecked` passes. */
const standing = (reason: string): Refusal => ({ reason, instead: null, isPassable: false })

/**
 * What the call's result carries besides: where a line of the log could not be written, or where the agent was stopped as
 * it started.
 */
function withContext(result: ToolCallResult, unsaved: readonly string[]): ToolCallResult {
  if (unsaved.length === 0 || result.deny !== undefined) return result
  return { ...result, context: [...(result.context ?? []), ...new Set(unsaved)] }
}

/**
 * The first entry of `holds` that holds the agent back, with its trigger and its sentence, or `null` for none. Each entry
 * is asked though one before it broke, so that a broken entry hides no stop; the first break is thrown only where none
 * holds.
 */
export async function findHold(
  holds: readonly DispatchHold[],
  scope: Scope,
  agent: string,
): Promise<{ readonly trigger: string; readonly sentence: string } | null> {
  let fault: { readonly error: unknown } | null = null
  for (const hold of holds) {
    try {
      const held = await hold.ask(scope, agent)
      if (held !== null) return held
    } catch (error) {
      fault ??= { error }
    }
  }
  if (fault !== null) throw fault.error
  return null
}

/**
 * Enters what waits in the ledger and answers what the coordinator reads: the hold's sentence, or, where the entry could
 * not be written, that nothing started and why. What waits never starts unrecorded, so it throws nothing: a hook's
 * `.catch` would let the agent start. `who` names the agent in that answer, and `work` is as `openEntry` takes it.
 */
async function holdBack(
  $: EngineInterface,
  scope: Scope,
  entry: NewEntry,
  { sentence, who }: { readonly sentence: string; readonly who: string },
  work?: string,
): Promise<string> {
  try {
    const opened = await enter($, scope, entry, work)
    return opened?.kind === 'opened' ? sentence : holdTexts.unrecorded(who, reasonOf(opened))
  } catch (error) {
    return holdTexts.unrecorded(who, error instanceof Error ? error.message : String(error))
  }
}

/**
 * Enters what waits in the ledger, where it does not wait there yet: an open entry of the same kind, agent, trigger and
 * text stands for it, as where the same dispatch or message is held a second time, so that nothing is named twice. An
 * entry that names no agent is opened each time, since nothing tells two such calls apart. `work` is as `openEntry` takes
 * it.
 */
async function enter($: EngineInterface, scope: Scope, entry: NewEntry, work?: string): Promise<Opened | null> {
  if (entry.agent !== undefined) {
    const { items } = await readOpen($, scope, work)
    const same = items.find(
      (open) =>
        open.kind === entry.kind &&
        open.agent === entry.agent &&
        open.trigger === entry.trigger &&
        open.text === entry.text,
    )
    if (same !== undefined) return { kind: 'opened', id: same.id }
  }
  return openEntry($, scope, entry, work)
}

/** Why a file was not written. Where the ledger was not found, this conversation no longer holds the folder. */
const reasonOf = (written: Exclude<Written, { readonly kind: 'written' }> | null): string =>
  endUnwritten(written ?? { kind: 'stopped' })?.text ?? ''

interface Live {
  /** The name of the work. */
  readonly work: string
  /** Its folder. */
  readonly folder: string
  readonly session: Session
}

/**
 * Whether this conversation held the folder and another one is named there now, as the step back judges it. A file that
 * is gone names nobody, so nobody took the folder.
 */
async function isTakenFrom($: EngineInterface, scope: Scope): Promise<boolean> {
  const standing = await look($, scope)
  return standing.kind === 'replaced' && standing.by !== null
}

/**
 * The session of the work this conversation holds, where it has no end. Where the folder's file or the work's record
 * cannot be read, nothing tells whether a session is live: that is a fault, which the person is told of once, and the
 * call then goes on as `onDefinition` gives it.
 */
async function findLiveSession($: EngineInterface, scope: Scope): Promise<Live | null> {
  const standing = await look($, scope)
  if (standing.kind === 'unknown') throw new StepFailed(dispatchSteps.work, new Error(standing.file.cause))
  if (standing.kind !== 'holds') return null
  const folder = workFolder(scope.place.roots, standing.held.work)
  const read = await readJson($, workFile(folder), asWork)
  if (read.kind === 'unreadable') throw new StepFailed(dispatchSteps.work, new Error(read.file.cause))
  if (read.kind !== 'found' || read.value.end !== null) return null
  const session = findOpenSession(read.value)
  return session === null ? null : { work: standing.held.work, folder, session }
}

/**
 * What the dispatch reads of an order: its job, its item and the agent whose work it takes up, by its header, and the
 * paths it lists.
 */
interface OrderRead {
  readonly job: Job
  readonly item: string | null
  readonly succeeds: string | null
  readonly paths: readonly string[]
  readonly text: string
}

/**
 * The order, or `null` where none can be read, where its header names no job, or where its first line names another
 * agent. A file system that ignores case opens `S1-BUILD`'s order for `s1-build`, a name whose record stands nowhere.
 */
async function readOrder($: EngineInterface, folder: string, name: string): Promise<OrderRead | null> {
  const found = await readText($, briefFile(folder, name))
  if (found.kind !== 'found') return null
  const text = found.value
  const [header = ''] = text.split('\n\n')
  const [first, ...lines] = header.split('\n')
  if (first !== briefTexts.agent(name)) return null
  const prefix = briefTexts.job('')
  const line = lines.find((one) => one.startsWith(prefix))
  const job = findJob(line?.slice(prefix.length) ?? '')
  if (job.kind !== 'job') return null
  // The item's line opens with what stands before its id, and the id ends where the title's part begins.
  const [opening = '', between = ''] = briefTexts.item('\0', '').split('\0')
  const item =
    lines
      .find((one) => one.startsWith(opening))
      ?.slice(opening.length)
      .split(between)[0] ?? null
  // Read as `brief` reads it, from the first block alone, so that no line of the notes or of a later part names it.
  const predecessor = succeedsIn(text)
  const succeeds = predecessor !== null && isName(predecessor) ? predecessor : null
  return { job: job.job, item, succeeds, paths: pathsIn(text), text }
}

/**
 * The paths the order lists under its heading, the item's and the call's own, which `brief` rendered it with. Notes
 * cannot open such a heading, since the renderer indents a line of theirs that opens with `#`.
 */
function pathsIn(text: string): readonly string[] {
  const heading = `## ${briefTexts.paths}\n\n`
  const start = text.indexOf(`\n${heading}`)
  if (start === -1) return []
  const body = text.slice(start + heading.length + 1).split('\n\n')[0] ?? ''
  return body
    .split('\n')
    .map((line) => /^- `(.*)`$/.exec(line)?.[1])
    .filter((path) => path !== undefined)
}

/** The prompt that stands in place of the coordinator's. A page that cannot be read is left out; its source names it. */
async function promptFor(
  $: EngineInterface,
  scope: Scope,
  { order, isPlanSession, path }: { readonly order: OrderRead; readonly isPlanSession: boolean; readonly path: string },
): Promise<string> {
  const files = promptFiles($.plugin.root, scope.place.workspace, { job: order.job, paths: order.paths, isPlanSession })
  const part = async (file: string) => {
    const found = await readText($, file)
    return found.kind === 'found' ? { path: file, text: found.value } : null
  }
  const [pages, goalAdditions, jobPage] = await Promise.all([
    Promise.all(files.pages.map(part)),
    part(files.goalAdditions),
    part(files.jobPage),
  ])
  return promptOf({
    pages: pages.filter((page) => page !== null),
    goalAdditions,
    jobPage,
    order: { path, text: order.text },
  })
}

/**
 * The answer to a spawn. Every start of an agent of orchestra's goes through `start`: a new agent of an ordered dispatch,
 * one whose dispatch handler broke or that a pass let out, and one that a message starts again. Any other agent starts by
 * `goOn` and costs no read.
 */
export async function answerSpawn(
  $: EngineInterface,
  e: AgentSpawnInput,
  run: GoingOn<AgentSpawnInput, AgentSpawnResult>,
  holds: readonly DispatchHold[],
): Promise<AgentSpawnResult> {
  if (e.resume !== undefined) return answerResume($, e, run, { agentId: e.resume.agentId, holds })
  const sending = sendings.get(e.tool_use_id)
  if (sending === undefined) return answerUnsent($, e, run, holds)
  // The spawn writes under its own signal: the call's may be aborted while the agent starts all the same.
  const scope = { ...sending.scope, signal: run.signal }
  run.know(scope)
  const { name, work } = sending.started
  return start($, e, run, {
    scope,
    holds,
    name,
    // A hold that fell since the call asked, as the person's stop: the start is refused, and the call's record goes.
    holdBack: (held) => holdBack($, scope, dispatchEntry(name, name, held.trigger, true), { ...held, who: name }),
    write: async (started) => {
      const noted = await noteSpawn($, { ...sending, scope }, e, started).then(
        () => null,
        (error: unknown) => ({ error }),
      )
      await closeWaiting($, scope, { work, name })
      if (noted !== null) throw noted.error
    },
    // The call answers once these are done, whether they went through or not, so that no answer leaves the record unwritten.
    onStarted: (note) => spawned.set(e.tool_use_id, note),
  })
}

/** What a start of an agent of orchestra's is given besides the event: where it writes, and what. */
interface Starting {
  readonly scope: Scope
  readonly holds: readonly DispatchHold[]
  /** The name each hold is asked of, or `''` where the agent could bear no order's. */
  readonly name: string
  /** Enters the start that a hold holds in the ledger, and gives the sentence the start is refused with. */
  readonly holdBack: (held: { readonly trigger: string; readonly sentence: string }) => Promise<string>
  /** What is written once Claude Code gives the agent's id, or `null` for nothing. */
  readonly write: ((started: { readonly agentId: string; readonly model: string }) => Promise<void>) | null
  /**
   * Given, as soon as the agent has started, what its writes and the last look come to: the sentence the call says
   * besides. Where no call is there to say it, an agent the last look could not stop is a fault, so that the person hears
   * of it.
   */
  readonly onStarted?: (note: Promise<string | null>) => void
}

/**
 * The steps of every start. The holds are asked, and where one holds, nothing starts. Nothing before `goOn` throws, since
 * a hook's `.catch` would start the agent with nothing written: a look at the folder or a hold that throws is a fault that
 * keeps nothing from being written down, and is thrown once the rest is done. The agent starts
 * by `goOn`; with the id Claude Code gives it, `write` writes its index and record; then the holds are asked once more,
 * and an agent held now is stopped, as where the person's stop fell while Claude Code made it. A fault after `goOn` leaves
 * the start as Claude Code made it, and the first is thrown, as one: where nothing says what the last look came to, an
 * agent it could not stop is one too.
 */
async function start(
  $: EngineInterface,
  e: AgentSpawnInput,
  run: GoingOn<AgentSpawnInput, AgentSpawnResult>,
  { scope, holds, name, holdBack: refused, write, onStarted }: Starting,
): Promise<AgentSpawnResult> {
  let fault: { readonly error: unknown } | null = null
  const isTaken = await isTakenFrom($, scope).catch((error: unknown) => {
    fault = { error }
    return false
  })
  if (isTaken) return { deny: takeoverStrings.noAgent }
  const held = await findHold(holds, scope, name).catch((error: unknown) => {
    fault = { error }
    return null
  })
  if (held !== null) return { deny: await refused(held) }
  const result = await run.goOn(e)
  const { agentId } = result
  if (agentId !== undefined) {
    const written = (write === null ? Promise.resolve() : write({ agentId, model: result.model })).then(
      () => null,
      (error: unknown) => ({ error }),
    )
    const looked = written.then(() => stopIfHeld($, scope, holds, { name, agentId }))
    onStarted?.(looked.then((look) => look?.sentence ?? null).catch(() => null))
    const failure = await written
    fault ??= failure
    const look = await looked.catch((error: unknown) => {
      fault ??= { error }
      return null
    })
    if (onStarted === undefined && look?.isStopped === false) {
      fault ??= { error: new StepFailed(dispatchSteps.stopAtStart, new Error(look.sentence)) }
    }
  }
  if (fault !== null) throw fault.error
  return result
}

/**
 * Stops an agent that a hold holds now that its index and record are written: the stop writes its mark before it lists
 * the agents, so either its list sees the index or this look sees the stop. The agent has started, so its name is used
 * up, its record ends as stopped through its end, and no entry asks for the same call again. It gives the sentence for the
 * call's result and whether the agent was stopped, or `null` where nothing holds. The agent counts as stopped only where
 * `TaskStop` went through, or where Claude Code lists it as ended, as where the stop got there first; otherwise the
 * sentence says that it runs and why.
 */
async function stopIfHeld(
  $: EngineInterface,
  scope: Scope,
  holds: readonly DispatchHold[],
  { name, agentId }: { readonly name: string; readonly agentId: string },
): Promise<{ readonly sentence: string; readonly isStopped: boolean } | null> {
  const held = await findHold(holds, scope, name)
  if (held === null) return null
  const stoppedAtStart = { sentence: holdTexts.stoppedAtStart(name, held.sentence), isStopped: true }
  const stopped = await $.tool.call({ tool: 'TaskStop', task_id: agentId }).then(
    (result) => result.deny ?? (result.isError === true ? (result.text ?? '') : null),
    (error: unknown) => (error instanceof Error ? error.message : String(error)),
  )
  if (stopped === null) return stoppedAtStart
  const listed = (await $.agent.list()).find(({ id }) => id === agentId)
  return listed !== undefined && hasEnded(listed.status)
    ? stoppedAtStart
    : { sentence: holdTexts.unstoppedAtStart(name, held.sentence, stopped), isStopped: false }
}

/**
 * The ledger entry of a dispatch that waits under a hold, at its call and at its spawn alike, so that the same dispatch
 * held twice finds its entry. `isOrdered` is whether an order of its name and type stands; `who` names it where it has no
 * name.
 */
function dispatchEntry(name: string | null, who: string, trigger: string, isOrdered: boolean): NewEntry {
  const entry = { kind: 'dispatch', holder: 'coordinator', trigger }
  const text = isOrdered && name !== null ? holdTexts.dispatch(name) : holdTexts.unordered(who)
  return name === null ? { ...entry, text } : { ...entry, text, agent: name }
}

/**
 * The start of an agent whose call no handler sent on, as where the dispatch's handler broke and the call went on as made.
 * An agent of orchestra's whose order of its name and of its very type stands in the work of a live session, with no
 * record yet, then gets its record and index as an ordered dispatch does, so that it reads its order and files its
 * report. One that a pass let go out without an order, or against its order's type, gets none, and an agent of any other
 * type costs no read.
 */
async function answerUnsent(
  $: EngineInterface,
  e: AgentSpawnInput,
  run: GoingOn<AgentSpawnInput, AgentSpawnResult>,
  holds: readonly DispatchHold[],
): Promise<AgentSpawnResult> {
  if (!ownTypes.has(e.subagentType)) return run.goOn(e)
  const scope = await makeScope($, run)
  run.know(scope)
  const name = e.name !== undefined && isName(e.name) ? e.name : null
  const who = name ?? e.subagentType
  return start($, e, run, {
    scope,
    holds,
    name: name ?? '',
    holdBack: async (held) => {
      // Where the order cannot be read, the entry says as the call's would have.
      const isOrdered =
        name !== null && (await orderedIn($, scope, name, e.subagentType).then((found) => found !== null, () => true))
      return holdBack($, scope, dispatchEntry(name, who, held.trigger, isOrdered), { ...held, who })
    },
    write: name === null ? null : (started) => recordUnsent($, scope, e, { ...started, name }),
  })
}

/** The live session and the order of this name, where one stands of this very type, as the call would have found it. */
async function orderedIn(
  $: EngineInterface,
  scope: Scope,
  name: string,
  type: string,
): Promise<{ readonly live: Live; readonly order: OrderRead } | null> {
  const live = await findLiveSession($, scope)
  if (live === null) return null
  const order = await readOrder($, live.folder, name)
  return order === null || `orchestra:${typeOf(order.job)}` !== type ? null : { live, order }
}

/** The record and index of an agent that `answerUnsent` started, where its order stands as the call would have found it. */
async function recordUnsent(
  $: EngineInterface,
  scope: Scope,
  e: AgentSpawnInput,
  { name, agentId, model }: { readonly name: string; readonly agentId: string; readonly model: string },
): Promise<void> {
  const found = await orderedIn($, scope, name, e.subagentType)
  if (found === null) return
  const { live, order } = found
  const treeRoot = await treeRootFor($, scope, order.job)
  const { claimed, sending } = await claimRecord($, scope, live, { name, type: e.subagentType, order, treeRoot })
  if (claimed.kind === 'taken') return
  failOn([claimed])
  await noteSpawn($, sending, e, { agentId, model })
  await closeWaiting($, scope, { work: live.work, name })
}

/**
 * Writes what the spawn of a dispatch gives: the agent's index in `started/`, and its id, model, tree and branch in its
 * record. The index and the record's id are written before the notes in `$.state`, since every reader knows the agent by
 * them, and an agent whose record holds no id counts as one that never started. The index takes the type that starts.
 */
async function noteSpawn(
  $: EngineInterface,
  { scope, folder, started, treeRoot }: Sending,
  e: AgentSpawnInput,
  { agentId, model }: { readonly agentId: string; readonly model: string },
): Promise<void> {
  const entry = { agentId, ...started, type: e.subagentType }
  const index = await writeJson($, scope, startedFile(scope.place.roots, agentId), entry)
  const now = timeAt(await $.clock.now())
  // Claude Code names an agent's tree and its branch by its id, the tree under the main checkout (docs/platform.md, D24).
  const tree = treeRoot === null ? null : `${treeRoot}/.claude/worktrees/agent-${agentId}`
  const branch = treeRoot === null ? null : `worktree-agent-${agentId}`
  const made: JsonValue[] =
    tree === null || branch === null
      ? []
      : [
          { kind: 'tree', path: tree },
          { kind: 'branch', name: branch },
        ]
  const record = await changeJson($, scope, recordFile(folder, started.name), asHelper, (old) =>
    old === null
      ? null
      : { agentId, model, tree, branch, lastEventAt: now, created: [...(old.created ?? []), ...made] },
  )
  await noteStarted($, agentId)
  await hear($, agentId, now, true)
  failOn([index, record])
}

/** Throws the first write that did not go through, as one fault. Where another conversation took the folder, none is. */
function failOn(writes: readonly Written[], step: string = dispatchSteps.record): void {
  const failed = writes.find(({ kind }) => kind !== 'written' && kind !== 'stopped')
  if (failed !== undefined) throw new StepFailed(step, new Error(failed.kind))
}

/**
 * A message that starts an agent again: held back where an entry of `holds` holds it, and otherwise noted. The program's
 * send-back to an agent that waits for its own background work is refused; the send-back, and any start of an agent that
 * waits, pass every hold.
 */
async function answerResume(
  $: EngineInterface,
  e: AgentSpawnInput,
  run: GoingOn<AgentSpawnInput, AgentSpawnResult>,
  { agentId, holds }: { readonly agentId: string; readonly holds: readonly DispatchHold[] },
): Promise<AgentSpawnResult> {
  const found = await findStarted($, agentId)
  if (found.kind === 'unreadable') throw new StepFailed(dispatchSteps.started, new Error(found.file.cause))
  if (found.kind === 'missing') {
    return ownTypes.has(e.subagentType) ? resumeUnindexed($, e, run, { agentId, holds }) : run.goOn(e)
  }
  const { work, name, conversation } = found.value
  const scope = scopeFor($, await makeScope($, run), conversation)
  run.know(scope)
  const path = recordFile(workFolder(scope.place.roots, work), name)
  const record = await readJson($, path, asHelper)
  const status = (await $.agent.list()).find(({ id }) => id === agentId)?.status
  const resume = resumeOf(record.kind === 'found' ? record.value : null, e.prompt, status)
  // An agent that waits for its own background work has not ended, so the send-back is taken back, and it stays at work.
  if (resume === 'sendBack' && status === 'waiting') {
    failOn([await changeJson($, scope, path, asHelper, (old) => (old === null ? null : { isSentBack: false }))])
    return { deny: endTexts.waitsForItsWork(name) }
  }
  return start($, e, run, {
    scope,
    // A message waits while a hold holds; the send-back and the start of an agent that waits belong to a round under way.
    holds: resume === 'message' ? holds : [],
    name,
    holdBack: async (held) => {
      // A message sent by a ref, or by the program itself, stands in no messages file, so its entry points at none. One
      // that `SendMessage` recorded is the file's last, written just before it went on, and its entry names it by time.
      // Where the same text was held before and stands as not delivered, the entry names that first one, so that the
      // message held again finds its entry.
      const messages = messagesFile(workFolder(scope.place.roots, work), name)
      const kept = await readText($, messages)
      const file = kept.kind === 'found' ? kept.value : ''
      const all = messagesOf(file)
      const last = all.at(-1)
      const isKept = last !== undefined && e.prompt !== '' && last.text === e.prompt
      const unsent = (at: string): boolean => file.includes(messageTexts.notDelivered(at, '').slice(0, -1))
      const first = all.find(({ at, text }) => text === e.prompt && unsent(at)) ?? last
      const text =
        isKept && first !== undefined ? holdTexts.message(name, messages, first.at) : holdTexts.unkeptMessage(name)
      const entry = { kind: 'message', text, holder: 'coordinator', trigger: held.trigger, agent: name }
      return holdBack($, scope, entry, { ...held, who: name }, work)
    },
    write: ({ agentId: id }) =>
      noteResume($, scope, { work, name, agentId: id, prompt: e.prompt, status, dispatcher: conversation }),
  })
}

/**
 * What starts an agent again: the program's own send-back, which its record marks before it sends; a start of an agent
 * that Claude Code lists as waiting for its own background work, by Claude Code's wake or by a message, whose round has
 * not ended; or a message to an agent that has ended, which opens a round. `status` is the agent's in Claude Code's list.
 */
function resumeOf(
  record: Helper | null,
  prompt: string,
  status: AgentStatus | undefined,
): 'sendBack' | 'wake' | 'message' {
  if (record?.isSentBack === true && prompt === endTexts.callReport) return 'sendBack'
  return status === 'waiting' ? 'wake' : 'message'
}

/**
 * Writes what a start by a message gives: that this process started the agent, and in its record that it runs. Each
 * message held back for it was named to the coordinator when its hold was lifted, and its file keeps the text, so its
 * entries close. The log's line on a send-back is written here, once its start went through.
 *
 * A message starts an agent only after it has ended, since one to an agent that runs is delivered into its turn, so each
 * such start opens a round, as `roundOf` in mod/io/messages.ts heads the message: but the program's own send-back, which
 * is part of the round it ended, and the start of an agent that waits, as `resumeOf` tells them. The send-back is told apart by its
 * words together with the record's mark that it was sent, which `sendBack` in mod/events/end.ts writes before it sends:
 * the mark alone may stand from an end that never settled, as one a hook beneath took, and the words alone may be the
 * coordinator's. A new round starts without the last one's send-back and without the mark that a call of `report` broke
 * in it.
 */
async function noteResume(
  $: EngineInterface,
  scope: Scope,
  {
    work,
    name,
    agentId,
    prompt,
    status,
    dispatcher,
  }: {
    readonly work: string
    readonly name: string
    readonly agentId: string
    readonly prompt: string
    readonly status: AgentStatus | undefined
    readonly dispatcher: string
  },
): Promise<void> {
  await noteStarted($, agentId)
  const now = timeAt(await $.clock.now())
  // Its record says it runs from here on, so no first request writes it.
  await hear($, agentId, now, false)
  const path = recordFile(workFolder(scope.place.roots, work), name)
  const resumed = { as: 'message' as ReturnType<typeof resumeOf>, round: 1 }
  const record = await changeJson($, scope, path, asHelper, (old) => {
    if (old === null) return null
    const running = { state: 'running' as const, lastEventAt: now }
    resumed.as = resumeOf(old, prompt, status)
    resumed.round = old.rounds ?? 1
    return resumed.as === 'message' ? { ...running, rounds: resumed.round + 1, isSentBack: false } : running
  })
  if (resumed.as === 'message') await markReportFault($, agentId, false)
  const logged =
    resumed.as === 'sendBack' && record.kind === 'written'
      ? await logLine($, scope, 'sentBack', { agent: name, round: resumed.round }, null, dispatcher)
      : null
  await closeWaiting($, scope, { work, name, message: prompt })
  failOn([record, ...(logged === null ? [] : [logged])])
}

/**
 * A message that starts an agent of one of orchestra's types again that no entry of `started/` names, as one a pass let
 * go out without an order: asked of each entry of `holds` all the same, and where one holds it, the start is refused and
 * waits in the ledger of the work this conversation holds. No messages file holds the message, so the entry says to send
 * it again, to the agent's name or its id. The name is the coordinator's own word, so where it could be no order's, each
 * hold is asked with no name and the entry names the agent by its id alone, as `answerAgentCall` treats such a call.
 */
async function resumeUnindexed(
  $: EngineInterface,
  e: AgentSpawnInput,
  run: GoingOn<AgentSpawnInput, AgentSpawnResult>,
  { agentId, holds }: { readonly agentId: string; readonly holds: readonly DispatchHold[] },
): Promise<AgentSpawnResult> {
  const scope = await makeScope($, run)
  run.know(scope)
  const name = e.name !== undefined && isName(e.name) ? e.name : null
  const who = name ?? agentId
  return start($, e, run, {
    scope,
    holds,
    name: name ?? '',
    holdBack: (held) => {
      const entry = {
        kind: 'message',
        text: holdTexts.unkeptMessage(who),
        holder: 'coordinator',
        trigger: held.trigger,
      }
      return holdBack($, scope, name === null ? entry : { ...entry, agent: name }, { ...held, who })
    },
    write: null,
  })
}

/**
 * When each agent of orchestra's that this process started, anew or by a message, was last heard of, by its id, and
 * whether its first request, which writes that it runs, is still to come. The time stands in `$.state` too, and goes into
 * the record only where the record is written for another reason.
 */
const heard = new Map<string, { readonly at: string; readonly isFirstDue: boolean }>()

/** Notes that the agent of this id was heard of at `at`. */
async function hear($: EngineInterface, agentId: string, at: string, isFirstDue: boolean): Promise<void> {
  heard.set(agentId, { at, isFirstDue })
  await $.state.set({ plugin: 'orchestra', key: 'lastEventAt', id: agentId }, at)
}

/**
 * Takes note of one request of an agent's loop, which goes on as it is: when the agent was last heard of, and at the first
 * request of a new agent that it runs, at the effort the request carries, which alone writes its record. A loop that is
 * no agent's of orchestra's started in this process costs one look in memory.
 */
export async function noteStep($: EngineInterface, e: TurnStepInput, run: Run): Promise<void> {
  const { agentId } = e
  const last = agentId === undefined ? undefined : heard.get(agentId)
  if (agentId === undefined || last === undefined) return
  const now = timeAt(await $.clock.now())
  await hear($, agentId, now, last.isFirstDue)
  if (!last.isFirstDue) return
  const found = await findStarted($, agentId)
  if (found.kind === 'unreadable') throw new StepFailed(dispatchSteps.started, new Error(found.file.cause))
  if (found.kind === 'missing') return
  const { work, name, conversation } = found.value
  const scope = scopeFor($, await makeScope($, run), conversation)
  run.know(scope)
  const { effort } = e
  const path = recordFile(workFolder(scope.place.roots, work), name)
  failOn([
    await changeJson($, scope, path, asHelper, (old) => {
      if (old === null) return null
      if (old.state !== 'dispatched') return { lastEventAt: now }
      return { state: 'running' as const, lastEventAt: now, ...(effort === undefined ? {} : { effort }) }
    }),
  ])
  heard.set(agentId, { at: now, isFirstDue: false })
}
