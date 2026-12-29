// The start of an agent: the `Agent` call, its spawn, and each request of its loop.
import type {
  AgentSpawnInput, AgentSpawnResult,
  EngineInterface,
  ToolCallInput,
  ToolCallResult,
  TurnStepInput
} from 'claude-code'
import { messageOf, StepFailed } from '../core/fault.ts'
import { checkCallOf, modelOf } from '../core/model.ts'
import { briefFile, briefsFolder, messagesFile, scratchFolder, sessionCacheFolder, startedFile, workFolder } from '../core/paths.ts'
import { asHelper, type Errand, type Helper, type Started } from '../core/records.ts'
import { timeAt } from '../core/time.ts'
import type { DispatchHold, GoingOn, Refusal, Run, Scope, Written } from '../core/types.ts'
import { findStarted, hasStarted, mayBeCheck, recordFile } from '../io/agents.ts'
import { findLiveSession, type Live } from '../io/at-hand.ts'
import { mayRun } from '../io/command-approval.ts'
import { readSettings, type Settings } from '../io/config.ts'
import { historyOf } from '../io/history.ts'
import { look } from '../io/holder.ts'
import { isUndelivered, messagesOf } from '../io/messages.ts'
import { logLine } from '../io/log.ts'
import { treeOf } from '../io/tree-record.ts'
import { setUpNote } from '../io/tree-setup.ts'
import { spellPath } from '../io/workspace.ts'
import { changeEntry, closeEntry, type NewEntry, type Opened, openEntry, readOpen } from '../io/ledger.ts'
import { makeScope, scopeFor } from '../io/scope.ts'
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
import { type Asking, passes, refuse, withContext, withUnsaved } from '../ops/do.ts'
import { type CheckOrder, linesBehind, writeCheckOrder } from '../ops/check-order.ts'
import { dispatchRefusals, dispatchSteps, dispatchTexts, holdTexts, limitError, unclaimed } from '../text/dispatch.ts'
import { checkTexts } from '../text/check.ts'
import { takeoverStrings } from '../text/takeover.ts'
import { workToLose } from './holder.ts'
import { startInTurn } from './isolate.ts'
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
 * The fields the call of a check keeps: Claude Code's own beside the tool's arguments, the three that orchestra gives
 * besides the prompt and the isolation, and whether the conversation waits for the agent. Any other, such as `cwd`, would
 * move the agent out of its copy. The prompt, model, effort and isolation are the order's.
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
  /** The entry of `started/`. */
  readonly started: Started
  /** The main checkout, under which the agent's tree is made, or `null` where the agent gets none. */
  readonly treeRoot: string | null
  /** The commit its order names, to which its tree is brought, or `null` for none. */
  readonly commit: string | null
  readonly errand: Errand
}

const sendings = new Map<string, Sending>()

/** The scope of each call under way of another agent, which says what the start of its agent left to say. */
const others = new Map<string, Scope>()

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
 * Where a call is another than the one orchestra gives, each such field and the value it should have, `undefined` for none.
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
 * The answer to an `Agent` call. In a conversation that holds a live session a call by the name of a check gets its order
 * written, and goes on by `goOn` with the prompt, model, effort and isolation the order calls for. Where an entry of
 * `holds` holds it, or Claude Code's limit on agents at once, it waits in the ledger instead. In the permission modes
 * `auto` and `plan` it goes on as it came, and is refused where it is another than orchestra gives. Each path that lets the
 * call through calls `goOn` once, and a refusal never. Where the agent gets a tree, the command of its set-up is put to
 * the person first, for any other agent too, since every tree made in a live session is set up. Such an agent may get
 * its tree by its own definition, which the call does not show, so each says what its start left to say. In a chat without
 * a work it goes on after a look at the state alone.
 */
export async function answerAgentCall<E extends ToolCallInput>(
  $: EngineInterface,
  e: E,
  run: GoingOn<E, ToolCallResult>,
  holds: readonly DispatchHold[],
): Promise<ToolCallResult> {
  if ((await workToLose($)) === null) return run.goOn(e)
  const fields = e as unknown as Readonly<Record<string, unknown>>
  const scope = await makeScope($, run)
  run.know(scope)
  const live = await findLiveSession($, scope)
  const isCheck = mayBeCheck(fields.subagent_type, fields.name)
  if (live === null) {
    // Whoever checks a work belongs to a session: elsewhere the call is the person's own.
    if (!isCheck) return run.goOn(e)
    // A conversation that lost the folder has nobody checked until the person takes it back.
    return (await isTakenFrom($, scope)) ? { deny: takeoverStrings.noAgent } : run.goOn(e)
  }

  const agentId = e.agentId ?? null
  const call: Asking = { ...scope, caller: agentId === null ? 'coordinator' : 'agent', agentId }
  const unsaved: string[] = []
  const deny = async (refusal: Refusal): Promise<ToolCallResult> => ({
    deny: withUnsaved(unsaved, await refuse($, tool, call, refusal, unsaved, live.work)).text,
  })
  /** The refusal for this reason, or `null` where `override` passes it. */
  const denyOnce = async (reason: string): Promise<ToolCallResult | null> => {
    const refusal: Refusal = { reason, instead: null, isPassable: true }
    return (await passes($, tool, call, refusal, unsaved, live.work)) ? null : deny(refusal)
  }
  const given = typeof fields.prompt === 'string' ? fields.prompt : ''
  if (!isCheck) {
    // Such an agent would read an order that is not its own, as where the name was left out.
    const namesOrder = given.includes(`${briefsFolder(live.folder)}/CHECK`)
    return (namesOrder ? await denyOnce(dispatchRefusals.noCheck) : null) ?? goOnOther($, e, run, scope, unsaved)
  }
  const name = String(fields.name)
  // Two agents would write one record, so `override` does not pass this.
  if (await hasStarted($, live.folder, name)) return deny(standing(dispatchRefusals.started(name)))
  const path = briefFile(live.folder, name)
  const orderLine = dispatchTexts.orderLine(path)
  const order = await writeCheckOrder($, scope, live, { name, behind: linesBehind(given, orderLine) })
  if (order === null) return deny(standing(checkTexts.nothingToCheck))

  const held = await findHold(holds, scope, name)
  if (held !== null) return { deny: await holdBack($, scope, dispatchEntry(name, held.trigger, order.errand), { ...held, who: name }) }
  const settings = await readSettings($, scope)
  const { layers } = settings
  const { root: treeRoot, refusal } = await treeFor($, scope)
  // The order names a copy, and without one the agent would work in the person's own folder.
  if (fields.isolation === 'worktree' && refusal !== null) return deny(standing(refusal))
  let onward = e
  if (await mustStayAsMade($)) {
    const ordered = checkCallOf({ name, session: live.session.name, path, hasTree: treeRoot !== null, layers })
    // The one harm that a second agent is to make happen stands behind the prompt.
    const prompt = given.startsWith(orderLine) ? orderLine : fields.prompt
    const differences = differencesOf({ ...fields, prompt }, { ...ordered })
    if (differences.length > 0) return deny(standing(dispatchRefusals.changed(name, differences)))
  } else {
    onward = {
      ...Object.fromEntries(Object.entries(fields).filter(([field]) => kept.includes(field))),
      prompt: order.text,
      ...modelOf(layers),
      ...(treeRoot === null ? {} : { isolation: 'worktree' }),
    } as unknown as E
  }

  // Behind all else that holds the call back or refuses it, since the person's yes past it counts for one call.
  const unread = order.unread === null ? null : await denyOnce(order.unread)
  if (unread !== null) return unread

  const answered = treeRoot === null ? [] : await askSetUp($, scope, settings)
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
    const helper = order.grown === null ? null : await readJson($, record, asHelper)
    const isBack = helper?.kind === 'found' && helper.value.report !== null
    return withContext(result, [...unsaved, ...answered, ...taken, ...(order.grown === null || isBack ? [] : [order.grown])])
  }
  // No agent started for the call, however it was answered: the spawn of one that did comes before the call's answer.
  await release()
  if (result.isError !== true || !(result.text ?? '').startsWith(limitError)) return result
  const opened = await enter($, scope, dispatchEntry(name, 'slot', order.errand))
  return {
    deny: opened?.kind === 'opened' ? holdTexts.slot(name, opened.id) : holdTexts.unrecorded(name, reasonOf(opened)),
  }
}

/**
 * Sends on the call of an agent that checks nothing. Where it asks for a tree, the command of the set-up is put to the person
 * first. The result says besides what the start left to say, as a check's does, and before it `unsaved`.
 */
async function goOnOther<E extends ToolCallInput>(
  $: EngineInterface,
  e: E,
  run: GoingOn<E, ToolCallResult>,
  scope: Scope,
  unsaved: readonly string[],
): Promise<ToolCallResult> {
  const { isolation } = e as unknown as Readonly<Record<string, unknown>>
  const answered = isolation === 'worktree' ? await askSetUp($, scope, await readSettings($, scope)) : []
  const id = e.tool_use_id
  others.set(id, scope)
  try {
    const result = await run.goOn(e)
    return withContext(result, [...unsaved, ...answered, ...((await takeSpawned(id)) ?? [])])
  } finally {
    others.delete(id)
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
async function askSetUp($: EngineInterface, scope: Scope, { inForce }: Settings): Promise<readonly string[]> {
  const { value } = inForce['tree.setup']
  const notes: string[] = []
  if (typeof value === 'string') await mayRun($, { ...scope, notes }, value)
  return notes
}

/**
 * `root` is the main checkout, under which the agent's tree is made, or `null` where it gets none. In a linked worktree the
 * tree lies under the main checkout (docs/platform.md, D24). `refusal` is the sentence on a Git that gives no answer.
 */
async function treeFor($: EngineInterface, scope: Scope): Promise<{ readonly root: string | null; readonly refusal: string | null }> {
  const { workspace } = scope.place
  const history = await historyOf($, workspace)
  if (history.git === 'missing') return { root: null, refusal: dispatchRefusals.gitMissing }
  if (history.git === 'unreadable') return { root: null, refusal: dispatchRefusals.gitUnreadable(history.refusal) }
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
  }: { readonly name: string; readonly order: CheckOrder; readonly treeRoot: string | null },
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
    tree: null,
    branch: null,
    rounds: 1,
    dispatchedAt,
    lastEventAt: null,
    errand: order.errand,
    reads: order.commit,
  }
  const path = recordFile(live.folder, name)
  const claimed = await createText($, scope, path, `${JSON.stringify(record, null, 2)}\n`)
  // The order names it, and a shell's `>` into a folder that does not stand fails.
  if (claimed.kind === 'written') await makeFolder($, scratch)
  const started = { work: live.work, name, session, conversation }
  return { claimed, sending: { scope, folder: live.folder, started, treeRoot, commit: order.commit, errand: order.errand }, path }
}

/** A refusal that nothing passes. */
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
    return holdTexts.unrecorded(who, messageOf(error))
  }
}

/**
 * Enters what waits in the ledger, where it does not wait there yet: an open entry of the same kind, agent, trigger and
 * text stands for it, as where the same dispatch or message is held a second time, so that nothing is named twice. `work` is
 * as `openEntry` takes it.
 */
async function enter($: EngineInterface, scope: Scope, entry: NewEntry, work?: string): Promise<Opened | null> {
  const { items } = await readOpen($, scope, work)
  const same = items.find(
    (open) => open.kind === entry.kind && open.agent === entry.agent && open.trigger === entry.trigger && open.text === entry.text,
  )
  if (same !== undefined) {
    // The call may have come again with another harm, and the last one counts.
    const isOther = JSON.stringify(same.errand) !== JSON.stringify(entry.errand)
    const changed = isOther ? await changeEntry($, scope, same.id, { errand: entry.errand }, work) : null
    return changed === null || changed.kind === 'written' ? { kind: 'opened', id: same.id } : changed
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

/**
 * The answer to a spawn. Every start of whoever checks goes through `start`: a new one, and one that a message starts
 * again. Any other agent starts by `goOn` and costs no read, but where its call waits to say what the set-up of its tree
 * came to. Each goes on in its turn, so that the making of its tree can tell whose it is.
 */
export async function answerSpawn(
  $: EngineInterface,
  e: AgentSpawnInput,
  beneath: GoingOn<AgentSpawnInput, AgentSpawnResult>,
  holds: readonly DispatchHold[],
): Promise<AgentSpawnResult> {
  const sending = sendings.get(e.tool_use_id)
  const run: typeof beneath = {
    ...beneath,
    goOn: (input) => startInTurn($, beneath.signal, sending?.commit ?? null, () => beneath.goOn(input)),
  }
  if (e.resume !== undefined) return answerResume($, e, run, { agentId: e.resume.agentId, holds })
  if (sending === undefined) return startOther($, e, run)
  // The spawn writes under its own signal: the call's may be aborted while the agent starts all the same.
  const scope = { ...sending.scope, signal: run.signal }
  run.know(scope)
  const { name, work } = sending.started
  return start($, e, run, {
    scope,
    holds,
    name,
    // A hold that fell since the call asked, as the person's stop: the start is refused, and the call's record goes.
    holdBack: (held) => holdBack($, scope, dispatchEntry(name, held.trigger, sending.errand), { ...held, who: name }),
    write: async (started) => {
      const noted = await noteSpawn($, { ...sending, scope }, started).then(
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

/** What a start of whoever checks is given besides the event: where it writes, and what. */
interface Starting {
  readonly scope: Scope
  readonly holds: readonly DispatchHold[]
  /** The name each hold is asked of. */
  readonly name: string
  /** Gives the sentence a held start is refused with, once the start stands in the ledger where one keeps it. */
  readonly holdBack: (held: { readonly trigger: string; readonly sentence: string }) => Promise<string>
  /** What is written once Claude Code gives the agent's id. */
  readonly write: (started: { readonly agentId: string; readonly model: string }) => Promise<void>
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
 * Claude Code gives it, `write` writes its index and record, for which its first request waits. A fault after `goOn` leaves
 * the start as Claude Code made it, and the first is thrown, as one.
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
    const written = write({ agentId, model: result.model }).then(
      () => null,
      (error: unknown) => ({ error }),
    )
    startWrites.set(agentId, written)
    const setUp = written.then(() => (onStarted === undefined ? null : setUpNote($, agentId)))
    onStarted?.(
      setUp.then(
        (sentence) => (sentence === null ? [] : [sentence]),
        () => [],
      ),
    )
    const failure = await written
    fault ??= failure
    await setUp.catch((error: unknown) => {
      fault ??= { error }
    })
  }
  if (fault !== null) throw fault.error
  return result
}

/**
 * The ledger entry of a dispatch that waits under a hold, at its call and at its spawn alike, so that the same dispatch
 * held twice finds its entry.
 */
const dispatchEntry = (name: string, trigger: string, errand: Errand): NewEntry => ({
  ...{ kind: 'dispatch', holder: 'coordinator', trigger },
  ...{ text: holdTexts.dispatch(name), agent: name, errand },
})

/** The start of an agent that checks nothing. Its call, which `others` names, says what the set-up of its tree came to. */
async function startOther(
  $: EngineInterface,
  e: AgentSpawnInput,
  run: GoingOn<AgentSpawnInput, AgentSpawnResult>,
): Promise<AgentSpawnResult> {
  const id = e.tool_use_id
  const calling = others.get(id)
  if (calling === undefined) return run.goOn(e)
  run.know({ ...calling, signal: run.signal })
  const result = await run.goOn(e)
  if (result.agentId === undefined) return result
  const note = setUpNote($, result.agentId)
  // The call says what there is to say, and a fault of the look is this spawn's to throw.
  const said = note.then((sentence) => (sentence === null ? [] : [sentence]))
  spawned.set(
    id,
    said.catch(() => []),
  )
  await note
  return result
}

/**
 * Writes what the spawn of a dispatch gives: the agent's index in `started/`, and its id, model, tree and branch in its
 * record. The index and the record's id are written before the notes in `$.state`, since every reader knows the agent by
 * them, and an agent whose record holds no id counts as one that never started.
 */
async function noteSpawn(
  $: EngineInterface,
  { scope, folder, started, treeRoot }: Sending,
  { agentId, model }: { readonly agentId: string; readonly model: string },
): Promise<void> {
  const index = await writeJson($, scope, startedFile(scope.place.roots, agentId), started)
  const now = timeAt(await $.clock.now())
  const own = treeRoot === null ? null : await treeOf($, { agentId, root: treeRoot, folder })
  const tree = own?.path ?? null
  const branch = own?.branch ?? null
  const record = await changeJson($, scope, recordFile(folder, started.name), asHelper, (old) =>
    old === null ? null : { agentId, model, tree, branch, lastEventAt: now },
  )
  await hear($, agentId, now, true)
  failOn([index, record])
}

/** Throws the first write that did not go through, as one fault. Where another conversation took the folder, none is. */
function failOn(writes: readonly Written[], step: string = dispatchSteps.record): void {
  const failed = writes.find(({ kind }) => kind !== 'written' && kind !== 'stopped')
  if (failed !== undefined) throw new StepFailed(step, new Error(failed.kind))
}

/** What a start by a message is answered with. */
interface Resuming extends Pick<Starting, 'holds'> {
  readonly agentId: string
}

/**
 * A message that starts an agent again: held back where an entry of `holds` holds it, and otherwise noted. A held one
 * waits in the ledger where the agent's messages file keeps it; otherwise its answer says to send it again. The start of an
 * agent that waits for its own work passes every hold.
 */
async function answerResume(
  $: EngineInterface,
  e: AgentSpawnInput,
  run: GoingOn<AgentSpawnInput, AgentSpawnResult>,
  { agentId, holds }: Resuming,
): Promise<AgentSpawnResult> {
  const found = await findStarted($, agentId)
  if (found.kind === 'unreadable') throw new StepFailed(dispatchSteps.started, new Error(found.file.cause))
  if (found.kind === 'missing') return run.goOn(e)
  const { work, name, conversation } = found.value
  const scope = scopeFor($, await makeScope($, run), conversation)
  run.know(scope)
  // Of an agent that Claude Code lists as waiting for its own work the round has not ended, whoever starts it again.
  const isUnderWay = (await $.agent.list()).some(({ id, status }) => id === agentId && status === 'waiting')
  const goOn = async (input: AgentSpawnInput): Promise<AgentSpawnResult> => {
    try {
      return await run.goOn(input)
    } catch (error) {
      if (!isUnderWay) $.ui.log(holdTexts.undelivered(name))
      throw error
    }
  }
  return start(
    $,
    e,
    { ...run, goOn },
    {
      scope,
      holds: isUnderWay ? [] : holds,
      name,
      holdBack: async (held) => {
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
        const entry = { kind: 'message', text, holder: 'coordinator', trigger: held.trigger, agent: name, messageAt: at }
        return holdBack($, scope, entry, { ...held, who: name }, work)
      },
      write: ({ agentId: id }) => noteResume($, scope, { work, name, agentId: id, isUnderWay }),
    },
  )
}

/**
 * Writes what a start by a message gives: that this process started the agent, and in its record that it runs. Each
 * message held back for it was named to the conversation when its hold was lifted, and its file keeps the text, so its
 * entries close. A message to an agent that runs is delivered into its turn, so a start by a message opens a round, as
 * `roundOf` in mod/io/messages.ts heads the message: but the start of an agent that waits for its own work.
 */
async function noteResume(
  $: EngineInterface,
  scope: Scope,
  { work, name, agentId, isUnderWay }: { readonly work: string; readonly name: string; readonly agentId: string; readonly isUnderWay: boolean },
): Promise<void> {
  const now = timeAt(await $.clock.now())
  // Its record says it runs from here on, so no first request writes it.
  await hear($, agentId, now, false)
  const path = recordFile(workFolder(scope.place.roots, work), name)
  const opened = { round: 1 }
  const record = await changeJson($, scope, path, asHelper, (old) => {
    if (old === null) return null
    opened.round = (old.rounds ?? 1) + 1
    return { state: 'running' as const, lastEventAt: now, ...(isUnderWay ? {} : { rounds: opened.round }) }
  })
  if (isUnderWay) {
    failOn([record])
    return
  }
  await closeWaiting($, scope, { work, name, kind: 'message' })
  const logged = record.kind === 'written' ? await logLine($, scope, 'messaged', { agent: name, round: opened.round }) : null
  failOn([record, ...(logged === null ? [] : [logged])])
}

/** What the last start of each agent of orchestra's writes, by the agent's id, settled whether it went through or not. */
const startWrites = new Map<string, Promise<unknown>>()

/** Waits until the last start of the agent of this id is written down, where this process started it. */
export async function startWritten(agentId: string): Promise<void> {
  await startWrites.get(agentId)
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
 * request of a new agent that it runs, at the effort the request carries, which alone writes its record. No request goes
 * out before the agent's start is written down: until then no fence knows a new agent, and an answer would be filed in the
 * round before. A loop that is no agent's of orchestra's started in this process costs two looks in memory.
 */
export async function noteStep($: EngineInterface, e: TurnStepInput, run: Run): Promise<void> {
  const { agentId } = e
  if (agentId === undefined) return
  await startWritten(agentId)
  const isFirstDue = heard.get(agentId)
  if (isFirstDue === undefined) return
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
