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
import { calledAs, typeOf } from '../core/jobs.ts'
import { agentCallOf, modelOf } from '../core/model.ts'
import { isPlanning } from '../core/names.ts'
import { briefFile, briefsFolder, messagesFile, scratchFolder, sessionCacheFolder, startedFile, workFolder } from '../core/paths.ts'
import { bodyOf, type OrderFacts, readFacts } from '../core/order.ts'
import { promptFiles, promptOf } from '../core/prompt.ts'
import { asHelper, type Helper, type Started } from '../core/records.ts'
import { timeAt } from '../core/time.ts'
import type { DispatchHold, GoingOn, JsonValue, Refusal, Scope, StartSteps, Written } from '../core/types.ts'
import { findStarted, hasStarted, isName, isOwnType, mayBeCheck, recordFile } from '../io/agents.ts'
import type { Noting } from '../io/command-approval.ts'
import { readSettings, type Settings } from '../io/config.ts'
import { historyOf } from '../io/history.ts'
import { findLiveSession, type Live, look } from '../io/holder.ts'
import { isUndelivered, messagesOf } from '../io/messages.ts'
import { logLine } from '../io/log.ts'
import { spellPath } from '../io/workspace.ts'
import { closeEntry, type NewEntry, type Opened, openEntry, readOpen } from '../io/ledger.ts'
import {
  changeJson,
  type Created,
  createText,
  makeFolder,
  readJson,
  readText,
  removeFile,
  writeJson,
} from '../io/store.ts'
import { endUnwritten } from '../io/work.ts'
import { type Asking, passes, refuse, type Run, withContext, withUnsaved } from '../ops/do.ts'
import { getsOwnTree } from '../ops/brief.ts'
import { isCheckOf, linesBehind, writeCheckOrder } from '../ops/check-order.ts'
import { markReportFault } from '../ops/report.ts'
import { briefGitTexts } from '../text/brief-git.ts'
import { endTexts } from '../text/report.ts'
import { dispatchRefusals, dispatchSteps, dispatchTexts, holdTexts, limitError, unclaimed } from '../text/dispatch.ts'
import { simpleTexts } from '../text/simple.ts'
import { takeoverStrings } from '../text/takeover.ts'
import { workToLose } from './holder.ts'
import { startInTurn } from './isolate.ts'
import { makeScope, scopeFor } from './session.ts'
import { watchAgents } from './watch.ts'

/**
 * Whether a call has to go on as it came. In the permission modes `auto` and `plan` Claude Code can refuse one that a hook
 * changed after its review (https://code.claude.com/docs/en/errors, "a hook changed this call's input after auto mode
 * reviewed it"). It is asked where a call would be changed, and nowhere else.
 */
export async function mustStayAsMade($: EngineInterface): Promise<boolean> {
  const { value: mode } = await $.state.get({ plugin: 'engine', key: 'mode' })
  return mode === 'auto' || mode === 'plan'
}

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
  /** All of the entry of `started/` but the type, which the spawn gives, since a hook may have changed it. */
  readonly started: Omit<Started, 'type'>
  /** The main checkout, under which Claude Code makes the agent's tree, or `null` where the agent gets none. */
  readonly treeRoot: string | null
  /** The commit its order names, to which its tree is brought, or `null` for none. */
  readonly commit: string | null
}

const sendings = new Map<string, Sending>()

/** The scope of each call under way that has no order behind it and says what the start of its agent left to say. */
const unordered = new Map<string, Scope>()

/**
 * The calls whose agent has started, each with the spawn's writes, settled whether they went through or not: the call
 * knows by it that a failure it answers with is not the start's, answers once the record holds the agent's id, and says
 * besides where the agent's tree was not set up.
 */
const spawned = new Map<string, Promise<readonly string[]>>()

/**
 * The sentences the call's result says besides, once the spawn's writes are done, or `null` where the call's agent has not
 * started. The call is forgotten.
 */
async function takeSpawned(id: string): Promise<readonly string[] | null> {
  const writes = spawned.get(id)
  if (writes === undefined) return null
  spawned.delete(id)
  return writes
}

/**
 * Where a call is another than the one `brief` gives, each such field and the value it should have, `undefined` for none.
 * The type and the name are the order's already, and the other fields in `kept` are free.
 */
function differencesOf(
  fields: Readonly<Record<string, unknown>>,
  given: Readonly<Record<string, unknown>>,
): readonly (readonly [field: string, value: unknown])[] {
  // Claude Code sets `consent` beside the arguments.
  const free = [...kept, 'consent']
  return Object.keys({ ...given, ...fields })
    .filter((field) => !free.includes(field) && fields[field] !== given[field])
    .map((field) => [field, given[field]])
}

/**
 * The answer to an `Agent` call. A call of orchestra's own types, in a conversation that holds a live session, finds its
 * order by its `name`, and goes on by `goOn` with the prompt, model, effort and isolation the order calls for. Where an
 * entry of `holds` holds it, or Claude Code's limit on agents at once, it waits in the ledger instead. In the permission
 * modes `auto` and `plan` it goes on as it came, and is refused where it is another than `brief` gives. Each path that
 * lets the call through calls `goOn` once, and a refusal never. Where the agent gets a tree, `steps` puts the command of its
 * set-up to the person first, for an agent of any other type too, since every tree made in a live session is set up. Such an
 * agent may get its tree by its own definition, which the call does not show, so each says what its start left to say. In
 * a chat without a work it goes on after a look at the state alone.
 */
export async function answerAgentCall<E extends ToolCallInput>(
  $: EngineInterface,
  e: E,
  run: GoingOn<E, ToolCallResult>,
  holds: readonly DispatchHold[],
  steps: StartSteps,
): Promise<ToolCallResult> {
  const fields = e as unknown as Readonly<Record<string, unknown>>
  const type = typeof fields.subagent_type === 'string' ? fields.subagent_type : ''
  if (!isOwnType(type) && (await workToLose($)) === null) return run.goOn(e)
  const scope = await makeScope($, run)
  run.know(scope)
  const live = await findLiveSession($, scope)
  const isCheckCall = mayBeCheck(type, fields.name)
  const isCheck = live !== null && isCheckCall && (await isCheckOf($, live, String(fields.name)))
  const given = typeof fields.prompt === 'string' ? fields.prompt : ''
  // One that names an order's file and is no such call, as where the name was left out, is refused below with what is amiss.
  const isForeign = !isOwnType(type) && !isCheck && !(live === null ? isCheckCall : given.includes(`${briefsFolder(live.folder)}/CHECK`))
  if (isForeign) return live === null ? run.goOn(e) : goOnUnordered($, e, run, { scope, steps, unsaved: [] })
  // Orchestra's agents belong to orchestra's sessions alone: elsewhere the call is the person's own.
  if (live === null) {
    // A conversation that lost the folder starts no agent of orchestra's until the person takes it back.
    if (await isTakenFrom($, scope)) return { deny: takeoverStrings.noAgent }
    // A stop stands for the work's session, whichever conversation holds the folder. No ledger can be written from here,
    // so the answer says that nothing waits.
    const name = typeof fields.name === 'string' && isName(fields.name) ? fields.name : null
    const held = await findHold(holds, scope, name ?? '')
    return held === null ? run.goOn(e) : { deny: holdTexts.heldUnkept(name ?? type, held.trigger) }
  }

  const agentId = e.agentId ?? null
  const call: Asking = {
    ...scope,
    caller: agentId === null ? 'coordinator' : 'agent',
    agentId,
  }
  const unsaved: string[] = []
  const deny = async (refusal: Refusal): Promise<ToolCallResult> => ({
    deny: withUnsaved(unsaved, await refuse($, tool, call, refusal, unsaved, live.work)).text,
  })
  const name = typeof fields.name === 'string' && isName(fields.name) ? fields.name : null
  // Two agents would write one record, so neither `override` nor `unchecked` passes this.
  if (name !== null && (await hasStarted($, live.folder, name))) return deny(standing(dispatchRefusals.started(name)))
  /** A call with no order of its own, or of another type than its order's, which `override` and `unchecked` pass. */
  const refuseUnordered = async (reason: string): Promise<ToolCallResult> => {
    const refusal: Refusal = { reason, instead: null, isPassable: true }
    if (!(await passes($, tool, call, [refusal], unsaved, live.work))) return deny(refusal)
    // A pass is the person's yes to the refusal, and lifts no hold: such an agent too waits in the ledger.
    const held = await findHold(holds, scope, name ?? '')
    if (held !== null) {
      const who = name ?? type
      return { deny: await holdBack($, scope, dispatchEntry(name, who, held.trigger, false), { ...held, who }) }
    }
    return goOnUnordered($, e, run, { scope, steps, unsaved })
  }
  if (name === null) return refuseUnordered(dispatchRefusals.noName)
  const orderLine = dispatchTexts.orderLine(briefFile(live.folder, name))
  let grown = null as string | null
  if (isCheck) {
    const written = await writeCheckOrder($, scope, live, { name, notes: linesBehind(given, orderLine) })
    if (written === null) return deny(standing(simpleTexts.nothingToCheck))
    grown = written.grown
  }
  const order = await readOrder($, live.folder, name)
  if (order === null) return refuseUnordered(dispatchRefusals.noOrder(name, briefFile(live.folder, name)))
  const ordered = calledAs(order.job)
  if (!isCheck && ordered !== type) return refuseUnordered(dispatchRefusals.otherType(name, ordered, type))

  const settings = await readSettings($, scope)
  const isPlanSession = isPlanning({ name: live.work, kind: live.kind }, live.session.name)
  const held = await findHold(holds, scope, name)
  if (held !== null) {
    return { deny: await holdBack($, scope, dispatchEntry(name, name, held.trigger, true), { ...held, who: name }) }
  }
  const { layers } = settings
  const path = briefFile(live.folder, name)
  const { root: treeRoot, refusal } = await treeFor($, scope, live.folder, order)
  // The order names a tree, and without one the agent would work in the person's own folder.
  if (fields.isolation === 'worktree' && refusal !== null) return deny(standing(refusal))
  let onward = e
  if (await mustStayAsMade($)) {
    const { job, item } = order
    const ordered = agentCallOf({ name, job, item: item ?? '', path, hasTree: treeRoot !== null, layers })
    // The one harm that a second agent is to make happen stands behind the prompt of whoever checks a work without a plan.
    const prompt = isCheck && given.startsWith(orderLine) ? orderLine : fields.prompt
    const differences = differencesOf({ ...fields, prompt }, { ...ordered })
    if (differences.length > 0) return deny(standing(dispatchRefusals.changed(name, differences)))
  } else {
    onward = {
      ...Object.fromEntries(Object.entries(fields).filter(([field]) => kept.includes(field))),
      prompt: await promptFor($, scope, { order, isPlanSession, path }),
      ...modelOf(layers),
      ...(treeRoot === null ? {} : { isolation: 'worktree' }),
    } as unknown as E
  }

  const answered = treeRoot === null ? [] : await askSetUp(steps, scope, settings)
  const { claimed, sending, path: record } = await claimRecord($, scope, live, { name, order, treeRoot })
  if (claimed.kind === 'taken') return deny(standing(dispatchRefusals.started(name)))
  if (claimed.kind !== 'written') return { deny: unclaimed(name, reasonOf(claimed)) }

  const id = e.tool_use_id
  sendings.set(id, sending)
  /**
   * Where the agent did not start, its name is free again and no record says it was sent out. With a signal of its own,
   * since the call may have been abandoned, which aborts the handler's.
   */
  const release = async (): Promise<void> => {
    const removed = await removeFile($, { ...scope, signal: new AbortController().signal }, record)
    failOn([removed], dispatchSteps.release)
  }
  let result: ToolCallResult
  try {
    result = await run.goOn(onward)
  } catch (error) {
    if ((await takeSpawned(id)) === null) await release()
    throw error
  } finally {
    sendings.delete(id)
  }
  const taken = await takeSpawned(id)
  if (taken !== null) {
    // One that ran in the foreground has reported by now, so nothing waits for it.
    const helper = grown === null ? null : await readJson($, record, asHelper)
    const isBack = helper?.kind === 'found' && helper.value.report !== null
    return withContext(result, [...answered, ...taken, ...(grown === null || isBack ? [] : [grown])])
  }
  // No agent started for the call, however it was answered: the spawn of one that did comes before the call's answer.
  await release()
  if (result.isError !== true || !(result.text ?? '').startsWith(limitError)) return result
  const opened = await enter($, scope, dispatchEntry(name, name, 'slot', true))
  return {
    deny: opened?.kind === 'opened' ? holdTexts.slot(name, opened.id) : holdTexts.unrecorded(name, reasonOf(opened)),
  }
}

/**
 * Sends on a call with no order behind it. Where it asks for a tree, the command of the set-up is put to the person first.
 * The result says besides what the start left to say, as an ordered dispatch's does, and before it `unsaved`.
 */
async function goOnUnordered<E extends ToolCallInput>(
  $: EngineInterface,
  e: E,
  run: GoingOn<E, ToolCallResult>,
  { scope, steps, unsaved }: { readonly scope: Scope; readonly steps: StartSteps; readonly unsaved: readonly string[] },
): Promise<ToolCallResult> {
  const { isolation } = e as unknown as Readonly<Record<string, unknown>>
  const answered = isolation === 'worktree' ? await askSetUp(steps, scope, await readSettings($, scope)) : []
  const id = e.tool_use_id
  unordered.set(id, scope)
  try {
    const result = await run.goOn(e)
    return withContext(result, [...unsaved, ...answered, ...((await takeSpawned(id)) ?? [])])
  } finally {
    unordered.delete(id)
    spawned.delete(id)
  }
}

/**
 * Closes each open entry of the work that held back the agent of this name, since the agent has started now: each of the
 * kind `dispatch` at its dispatch, whatever it waited for, and each of the kind `message` where a message started it
 * again. Another agent's entry and a question stay open. The agent has started, so a close that cannot be written, or a
 * ledger line that cannot be read, is thrown as one fault, and the start stands.
 */
async function closeWaiting(
  $: EngineInterface,
  scope: Scope,
  { work, name, kind }: { readonly work: string; readonly name: string; readonly kind: 'dispatch' | 'message' },
): Promise<void> {
  const { items, unreadable } = await readOpen($, scope, work)
  const waiting = items.filter((entry) => entry.agent === name && entry.kind === kind)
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
 * Puts the command of the tree's set-up to the person at the `Agent` call, where the project has one. The dispatch goes on
 * whatever comes of it: the set-up asks again, by then without a dialog, and says itself what did not run. It gives what
 * the person answered in words of their own.
 */
async function askSetUp(steps: StartSteps, scope: Scope, { inForce }: Settings): Promise<readonly string[]> {
  const { value } = inForce['tree.setup']
  const notes: string[] = []
  const noting: Noting = { ...scope, notes }
  if (typeof value === 'string') await steps.mayRun(noting, value)
  return notes
}

/**
 * `root` is the main checkout, under which the tree of the order's agent is made, or `null` where the agent gets none. In a
 * linked worktree the tree lies under the main checkout (docs/platform.md, D24). `refusal` is the sentence on a Git that
 * gives no answer, where the agent would get a tree. `folder` is the work's.
 */
async function treeFor(
  $: EngineInterface,
  scope: Scope,
  folder: string,
  order: Pick<OrderRead, 'job' | 'paths'>,
): Promise<{ readonly root: string | null; readonly refusal: string | null }> {
  if (!(await getsOwnTree($, folder, order))) return { root: null, refusal: null }
  const { workspace } = scope.place
  const history = await historyOf($, workspace)
  if (history.git === 'missing') return { root: null, refusal: briefGitTexts.gitMissing }
  if (history.git === 'unreadable') return { root: null, refusal: briefGitTexts.gitUnreadable(history.refusal) }
  if (history.git === 'no') return { root: null, refusal: null }
  const root = history.mainCheckout === null ? workspace : await spellPath($, history.mainCheckout)
  return { root, refusal: null }
}

/**
 * Makes the record of an ordered agent as dispatched, only where none stands, so that of two calls of one name at once
 * one alone goes on, and its scratch folder with it, and gives what its spawn then writes.
 */
async function claimRecord(
  $: EngineInterface,
  scope: Scope,
  live: Live,
  {
    name,
    order,
    treeRoot,
  }: { readonly name: string; readonly order: OrderRead; readonly treeRoot: string | null },
): Promise<{ readonly claimed: Created; readonly sending: Sending; readonly path: string }> {
  const dispatchedAt = timeAt(await $.clock.now())
  const { roots, conversation } = scope.place
  const session = live.session.name
  const scratch = scratchFolder(sessionCacheFolder(roots, live.work, session), name)
  const record: Helper = {
    name,
    session,
    state: 'dispatched',
    report: null,
    agentId: null,
    type: `orchestra:${typeOf(order.job)}`,
    job: order.job,
    item: order.item,
    tree: null,
    branch: null,
    rounds: 1,
    dispatchedAt,
    lastEventAt: null,
    succeeds: order.succeeds,
    isSentBack: false,
  }
  const path = recordFile(live.folder, name)
  const claimed = await createText($, scope, path, `${JSON.stringify(record, null, 2)}\n`)
  // The order names it, and a shell's `>` into a folder that does not stand fails.
  if (claimed.kind === 'written') await makeFolder($, scratch)
  const started = { work: live.work, name, session, conversation }
  return { claimed, sending: { scope, folder: live.folder, started, treeRoot, commit: order.commit }, path }
}

/** A refusal that neither `override` nor `unchecked` passes. */
const standing = (reason: string): Refusal => ({ reason, instead: null, isPassable: false })

/**
 * The first entry of `holds` that holds the agent back, with its trigger and its sentence, or `null` for none. One that
 * breaks is thrown and hides those behind it, so only one that reads nothing may stand before the person's stop.
 */
async function findHold(
  holds: readonly DispatchHold[],
  scope: Scope,
  agent: string,
): Promise<{ readonly trigger: string; readonly sentence: string } | null> {
  for (const hold of holds) {
    const held = await hold.ask(scope, agent)
    if (held !== null) return held
  }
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

/**
 * Whether this conversation held the folder and another one is named there now, as the step back judges it. A file that
 * is gone names nobody, so nobody took the folder.
 */
async function isTakenFrom($: EngineInterface, scope: Scope): Promise<boolean> {
  const standing = await look($, scope)
  return standing.kind === 'replaced' && standing.by !== null
}

/** What the dispatch reads of an order: what it says of its agent, and its text. */
interface OrderRead extends OrderFacts {
  readonly text: string
}

/** The order, or `null` where none can be read or `readFacts` reads none. A name its line `Succeeds:` gives is a name. */
async function readOrder($: EngineInterface, folder: string, name: string): Promise<OrderRead | null> {
  const found = await readText($, briefFile(folder, name))
  if (found.kind !== 'found') return null
  const facts = readFacts(found.value, name)
  if (facts === null) return null
  const succeeds = facts.succeeds !== null && isName(facts.succeeds) ? facts.succeeds : null
  return { ...facts, succeeds, text: found.value }
}

/** The prompt that stands in place of the coordinator's. A page that cannot be read is left out; its source names it. */
async function promptFor(
  $: EngineInterface,
  scope: Scope,
  { order, isPlanSession, path }: { readonly order: OrderRead; readonly isPlanSession: boolean; readonly path: string },
): Promise<string> {
  // The pages of a reader go by what it reads, since it changes nothing.
  const paths = order.reads.length > 0 ? order.reads : order.paths
  const read = { job: order.job, paths, isPlanSession, stage: order.stage?.stage, checklists: order.checklists, isOfLarge: order.isOfLarge }
  // Their prompt is the order itself, but for the lines the program reads.
  if (order.job === 'check') return bodyOf(order.text)
  const files = promptFiles($.plugin.root, scope.place.workspace, read)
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
 * `goOn` and costs no read, but where its call waits to say what the set-up of its tree came to. Each goes on in its turn,
 * so that the making of its tree can tell whose it is.
 */
export async function answerSpawn(
  $: EngineInterface,
  e: AgentSpawnInput,
  beneath: GoingOn<AgentSpawnInput, AgentSpawnResult>,
  holds: readonly DispatchHold[],
  steps: StartSteps,
): Promise<AgentSpawnResult> {
  const sending = sendings.get(e.tool_use_id)
  const run: typeof beneath = {
    ...beneath,
    goOn: (input) => startInTurn($, beneath.signal, sending?.commit ?? null, () => beneath.goOn(input)),
  }
  if (e.resume !== undefined) return answerResume($, e, run, { agentId: e.resume.agentId, holds, steps })
  if (sending === undefined) return answerUnsent($, e, run, { holds, steps })
  // The spawn writes under its own signal: the call's may be aborted while the agent starts all the same.
  const scope = { ...sending.scope, signal: run.signal }
  run.know(scope)
  const { name, work } = sending.started
  return start($, e, run, {
    scope,
    holds,
    steps,
    isUnderWay: false,
    name,
    // A hold that fell since the call asked, as the person's stop: the start is refused, and the call's record goes.
    holdBack: (held) => holdBack($, scope, dispatchEntry(name, name, held.trigger, true), { ...held, who: name }),
    write: async (started) => {
      const noted = await noteSpawn($, { ...sending, scope }, e, started, steps).then(
        () => null,
        (error: unknown) => ({ error }),
      )
      await closeWaiting($, scope, { work, name, kind: 'dispatch' })
      if (noted !== null) throw noted.error
    },
    // The call answers once these are done, whether they went through or not, so that no answer leaves the record unwritten.
    onStarted: (notes) => spawned.set(e.tool_use_id, notes),
  })
}

/** What a start of an agent of orchestra's is given besides the event: where it writes, and what. */
interface Starting {
  readonly scope: Scope
  readonly holds: readonly DispatchHold[]
  readonly steps: StartSteps
  /** Whether a round is under way, as of an agent sent back for its report or one that waits for its own work. */
  readonly isUnderWay: boolean
  /** The name each hold is asked of, or `''` where the agent could bear no order's. */
  readonly name: string
  /** Gives the sentence a held start is refused with, once the start stands in the ledger where one keeps it. */
  readonly holdBack: (held: { readonly trigger: string; readonly sentence: string }) => Promise<string>
  /** What is written once Claude Code gives the agent's id, or `null` for nothing. */
  readonly write: ((started: { readonly agentId: string; readonly model: string }) => Promise<void>) | null
  /**
   * Given, as soon as the agent has started, what its writes and the set-up of its tree come to: the sentences the call
   * says besides.
   */
  readonly onStarted?: (notes: Promise<readonly string[]>) => void
}

/**
 * The steps of every start. The holds are asked, and where one holds, nothing starts. Nothing before `goOn` throws, since
 * a hook's `.catch` would start the agent with nothing written: a look at the folder or a hold that throws is a fault that
 * keeps nothing from being written down, and is thrown once the rest is done. The agent starts by `goOn`; with the id
 * Claude Code gives it, `write` writes its index and record. Last, where a round begins, the listing is taken that its
 * end is compared with. A fault after `goOn` leaves the start as Claude Code made it, and the first is thrown, as one.
 */
async function start(
  $: EngineInterface,
  e: AgentSpawnInput,
  run: GoingOn<AgentSpawnInput, AgentSpawnResult>,
  { scope, holds, steps, isUnderWay, name, holdBack: refused, write, onStarted }: Starting,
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
    const setUp = written.then(() => (onStarted === undefined ? null : steps.setUpNote(agentId)))
    onStarted?.(
      setUp.then(
        (sentence) => (sentence === null ? [] : [sentence]),
        () => [],
      ),
    )
    const failure = await written
    fault ??= failure
    const keep = (error: unknown): null => {
      fault ??= { error }
      return null
    }
    await setUp.catch(keep)
    if (!isUnderWay) await steps.noteListing(scope, agentId).catch(keep)
  }
  if (fault !== null) throw fault.error
  return result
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
 * report. One that a pass let go out without an order, or against its order's type, gets none, and its call, which
 * `unordered` names, says what its start left to say, as the call of an agent of any other type does.
 */
async function answerUnsent(
  $: EngineInterface,
  e: AgentSpawnInput,
  run: GoingOn<AgentSpawnInput, AgentSpawnResult>,
  { holds, steps }: { readonly holds: readonly DispatchHold[]; readonly steps: StartSteps },
): Promise<AgentSpawnResult> {
  const id = e.tool_use_id
  const calling = unordered.get(id)
  if (!isOwnType(e.subagentType)) {
    if (calling === undefined) return run.goOn(e)
    const other = { ...calling, signal: run.signal }
    run.know(other)
    const result = await run.goOn(e)
    if (result.agentId === undefined) return result
    const note = steps.setUpNote(result.agentId)
    // The call says what there is to say, and a fault of the look is this spawn's to throw.
    const said = note.then((sentence) => (sentence === null ? [] : [sentence]))
    spawned.set(
      id,
      said.catch(() => []),
    )
    await note
    return result
  }
  const scope = await makeScope($, run)
  run.know(scope)
  const name = e.name !== undefined && isName(e.name) ? e.name : null
  const who = name ?? e.subagentType
  return start($, e, run, {
    scope,
    holds,
    steps,
    isUnderWay: false,
    name: name ?? '',
    holdBack: async (held) => {
      // Where the order cannot be read, the entry says as the call's would have.
      const isOrdered =
        name !== null &&
        (await orderedIn($, scope, name, e.subagentType).then(
          (found) => found !== null,
          () => true,
        ))
      return holdBack($, scope, dispatchEntry(name, who, held.trigger, isOrdered), { ...held, who })
    },
    write: name === null ? null : (started) => recordUnsent($, scope, e, { ...started, name }, steps),
    ...(calling === undefined ? {} : { onStarted: (notes) => spawned.set(id, notes) }),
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
  steps: StartSteps,
): Promise<void> {
  const found = await orderedIn($, scope, name, e.subagentType)
  if (found === null) return
  const { live, order } = found
  const { root: treeRoot } = await treeFor($, scope, live.folder, order)
  const { claimed, sending } = await claimRecord($, scope, live, { name, order, treeRoot })
  if (claimed.kind === 'taken') return
  failOn([claimed])
  await noteSpawn($, sending, e, { agentId, model }, steps)
  await closeWaiting($, scope, { work: live.work, name, kind: 'dispatch' })
}

/**
 * Writes what the spawn of a dispatch gives: the agent's index in `started/`, and its id, model, tree and branch in its
 * record. The index and the record's id are written before the notes in `$.state`, since every reader knows the agent by
 * them, and an agent whose record holds no id counts as one that never started. The index takes the type that starts. One
 * that takes up another agent's work then takes over that agent's claims on paths.
 */
async function noteSpawn(
  $: EngineInterface,
  { scope, folder, started, treeRoot }: Sending,
  e: AgentSpawnInput,
  { agentId, model }: { readonly agentId: string; readonly model: string },
  steps: StartSteps,
): Promise<void> {
  // Whoever checks a work without a plan starts as Claude Code's own agent, and is a runner to all that reads this.
  const entry = { ...started, type: isOwnType(e.subagentType) ? e.subagentType : `orchestra:${typeOf('check')}` }
  const index = await writeJson($, scope, startedFile(scope.place.roots, agentId), entry)
  const now = timeAt(await $.clock.now())
  // The record gets the agent's id although its tree could not be found out, since one without an id never started.
  const asked =
    treeRoot === null
      ? null
      : await steps.treeOf({ agentId, root: treeRoot, folder }).then(
          (tree) => ({ tree, fault: null }),
          (error: unknown) => ({ tree: null, fault: { error } }),
        )
  const own = asked?.tree ?? null
  const tree = own?.path ?? null
  const branch = own?.branch ?? null
  const made: JsonValue[] =
    own === null ? [] : [{ kind: 'tree', path: own.path, ...(own.commit === null ? {} : { commit: own.commit }) }]
  const { work, name } = started
  const followed = { succeeds: null as string | null }
  const record = await changeJson($, scope, recordFile(folder, name), asHelper, (old) => {
    if (old === null) return null
    followed.succeeds = old.succeeds ?? null
    return { agentId, model, tree, branch, lastEventAt: now, created: made }
  })
  await hear($, agentId, now, true)
  failOn([index, record])
  if (asked?.fault) throw asked.fault.error
  const { succeeds } = followed
  if (succeeds !== null) await steps.takeClaims(scope, { work, name, succeeds })
}

/** Throws the first write that did not go through, as one fault. Where another conversation took the folder, none is. */
function failOn(writes: readonly Written[], step: string = dispatchSteps.record): void {
  const failed = writes.find(({ kind }) => kind !== 'written' && kind !== 'stopped')
  if (failed !== undefined) throw new StepFailed(step, new Error(failed.kind))
}

/** What a start by a message is answered with. */
interface Resuming extends Pick<Starting, 'holds' | 'steps'> {
  readonly agentId: string
}

/**
 * A message that starts an agent again: held back where an entry of `holds` holds it, and otherwise noted. A held one
 * waits in the ledger where the agent's messages file keeps it; otherwise its answer says to send it again. The
 * program's send-back to an agent that waits for its own background work is refused; the send-back, and any start of an
 * agent that waits, pass every hold.
 */
async function answerResume(
  $: EngineInterface,
  e: AgentSpawnInput,
  run: GoingOn<AgentSpawnInput, AgentSpawnResult>,
  { agentId, holds, steps }: Resuming,
): Promise<AgentSpawnResult> {
  const found = await findStarted($, agentId)
  if (found.kind === 'unreadable') throw new StepFailed(dispatchSteps.started, new Error(found.file.cause))
  if (found.kind === 'missing') {
    return isOwnType(e.subagentType) ? resumeUnindexed($, e, run, { agentId, holds, steps }) : run.goOn(e)
  }
  const { work, name, conversation } = found.value
  const scope = scopeFor($, await makeScope($, run), conversation)
  run.know(scope)
  const path = recordFile(workFolder(scope.place.roots, work), name)
  const record = await readJson($, path, asHelper)
  const status = await statusOf($, agentId)
  const resume = resumeOf(record.kind === 'found' ? record.value : null, e.prompt, status)
  // An agent that waits for its own background work has not ended, so the send-back is taken back, and it stays at work.
  if (resume === 'sendBack' && status === 'waiting') {
    failOn([await changeJson($, scope, path, asHelper, (old) => (old === null ? null : { isSentBack: false }))])
    return { deny: endTexts.waitsForItsWork(name) }
  }
  const goOn = async (input: AgentSpawnInput): Promise<AgentSpawnResult> => {
    try {
      return await run.goOn(input)
    } catch (error) {
      if (resume === 'message') $.ui.log(holdTexts.undelivered(name))
      throw error
    }
  }
  return start(
    $,
    e,
    { ...run, goOn },
    {
      scope,
      // A message waits while a hold holds; the send-back and the start of an agent that waits belong to a round under way.
      holds: resume === 'message' ? holds : [],
      steps,
      isUnderWay: resume !== 'message',
      name,
      holdBack: async (held) => {
        // A landing ends by itself within minutes, so its message waits in no ledger and the sender sends it again.
        if (held.trigger.startsWith('landed:')) return held.sentence
        // One that `SendMessage` recorded is the file's last, written just before it went on, and its entry names it by
        // time. Where the same text was held before and stands as not delivered, the entry names that first one, so that
        // the message held again finds its entry.
        const messages = messagesFile(workFolder(scope.place.roots, work), name)
        const kept = await readText($, messages)
        const file = kept.kind === 'found' ? kept.value : ''
        const all = messagesOf(file)
        const last = all.at(-1)
        // One sent by a ref, or by the program itself, stands in no messages file, so an entry could point at none.
        if (last === undefined || e.prompt === '' || last.text !== e.prompt) {
          return holdTexts.heldUnkept(name, held.trigger)
        }
        const { at } = all.find((one) => one.text === e.prompt && isUndelivered(file, one.at)) ?? last
        const text = holdTexts.message(name, messages, at)
        const entry = { kind: 'message', text, holder: 'coordinator', trigger: held.trigger, agent: name }
        return holdBack($, scope, entry, { ...held, who: name }, work)
      },
      write: ({ agentId: id }) => noteResume($, scope, { work, name, agentId: id, prompt: e.prompt, status }),
    },
  )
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
 * A message to an agent that runs is delivered into its turn, so a start by a message opens a round, as `roundOf` in
 * mod/io/messages.ts heads the message: but the program's own send-back, which is part of the round it ended, and the
 * start of an agent that waits for its own work, as `resumeOf` tells them. The send-back is told apart by its words
 * together with the record's mark that it was sent, which `sendBack` in mod/events/end.ts writes before it sends:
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
  }: {
    readonly work: string
    readonly name: string
    readonly agentId: string
    readonly prompt: string
    readonly status: AgentStatus | undefined
  },
): Promise<void> {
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
  if (resumed.as === 'message') {
    await markReportFault($, agentId, false)
    await closeWaiting($, scope, { work, name, kind: 'message' })
  }
  const logged =
    record.kind !== 'written'
      ? null
      : resumed.as === 'sendBack'
        ? await logLine($, scope, 'sentBack', { agent: name, round: resumed.round })
        : resumed.as === 'message'
          ? // `land` reads from it when the agent's last round began.
            await logLine($, scope, 'messaged', { agent: name, round: resumed.round + 1 })
          : null
  failOn([record, ...(logged === null ? [] : [logged])])
}

/** What Claude Code's own list says of the agent of this id; nothing where it lists none. */
async function statusOf($: EngineInterface, agentId: string): Promise<AgentStatus | undefined> {
  return (await $.agent.list()).find(({ id }) => id === agentId)?.status
}

/**
 * A message that starts an agent of one of orchestra's types again that no entry of `started/` names, as one a pass let
 * go out without an order: asked of each entry of `holds` all the same, but where it waits for its own work, and where
 * one holds it, the start is refused. No messages file holds the message, so nothing waits in the ledger, and the answer
 * says to send it again, to the agent's name or its id. The name is the coordinator's own word, so where it could be no
 * order's, each hold is asked with no name and the answer names the agent by its id alone, as `answerAgentCall` treats
 * such a call.
 */
async function resumeUnindexed(
  $: EngineInterface,
  e: AgentSpawnInput,
  run: GoingOn<AgentSpawnInput, AgentSpawnResult>,
  { agentId, holds, steps }: Resuming,
): Promise<AgentSpawnResult> {
  const scope = await makeScope($, run)
  run.know(scope)
  const name = e.name !== undefined && isName(e.name) ? e.name : null
  const who = name ?? agentId
  const isUnderWay = (await statusOf($, agentId)) === 'waiting'
  return start($, e, run, {
    scope,
    holds: isUnderWay ? [] : holds,
    steps,
    isUnderWay,
    name: name ?? '',
    holdBack: ({ trigger }) => Promise.resolve(holdTexts.heldUnkept(who, trigger)),
    write: null,
  })
}

/**
 * Each agent of orchestra's that this process started, anew or by a message, by its id, and whether its first request,
 * which writes that it runs, is still to come.
 */
const heard = new Map<string, boolean>()

/**
 * Notes that the agent of this id was heard of at `at`, in `$.state`, where `status` and an end read it. The time goes
 * into the record only where the record is written for another reason.
 */
async function hear($: EngineInterface, agentId: string, at: string, isFirstDue: boolean): Promise<void> {
  heard.set(agentId, isFirstDue)
  watchAgents($)
  await $.state.set({ plugin: 'orchestra', key: 'lastEventAt', id: agentId }, at)
}

/**
 * Takes note of one request of an agent's loop, which goes on as it is: when the agent was last heard of, and at the first
 * request of a new agent that it runs, at the effort the request carries, which alone writes its record. A loop that is
 * no agent's of orchestra's started in this process costs one look in memory.
 */
export async function noteStep($: EngineInterface, e: TurnStepInput, run: Run): Promise<void> {
  const { agentId } = e
  const isFirstDue = agentId === undefined ? undefined : heard.get(agentId)
  if (agentId === undefined || isFirstDue === undefined) return
  const now = timeAt(await $.clock.now())
  await hear($, agentId, now, isFirstDue)
  if (!isFirstDue) return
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
  heard.set(agentId, false)
}
