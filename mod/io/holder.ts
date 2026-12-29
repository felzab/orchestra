// Which conversation works in a folder: the newest word of the person decides.
import type { EngineInterface } from 'claude-code'
import {
  beginTurn,
  findOpenSession,
  goOnWith,
  hasNotReported,
  isTakenUp,
  isTypedCall,
  typePage,
} from '../core/holder.ts'
import { agentsFolder, heldFile, logFolder, workFile, workFolder } from '../core/paths.ts'
import { asHeld, asHelper, asLogLine, asWork, type Held, type Work } from '../core/records.ts'
import { timeAt } from '../core/time.ts'
import type { Call, Found, Refusal, Scope, Unreadable, Written } from '../core/types.ts'
import { holderStrings, type Stand } from '../text/holder.ts'
import { takeoverStrings } from '../text/takeover.ts'
import { isUnderWay, recordFile, runs } from './agents.ts'
import { orFault } from './fault.ts'
import { setOffered } from './offered.ts'
import { findClaude } from './plan-tier.ts'
import { changeJson, readEntries, readJson, readLines, writeJson } from './store.ts'
import { readRecord } from './work-record.ts'

export function readHeld($: EngineInterface, scope: Scope): Promise<Found<Held>> {
  return readJson($, heldFile(scope.place), asHeld)
}

/**
 * Notes which work this conversation holds, in its transcript too: Claude Code gives it back where the conversation is
 * taken up again or branched, and there `takeUp` in mod/events/session.ts holds it against the folder's file.
 */
export async function keepWork($: EngineInterface, work: string): Promise<void> {
  await $.state.set({ plugin: 'orchestra', key: 'heldWork' }, work, { lasts: 'transcript' })
}

// Who typed a call

/**
 * Run when the person types one of the two commands after which the calls of the model count as typed. A `start` drops
 * the answers kept for the work of an earlier one.
 */
export async function noteStart($: EngineInterface, page: 'start' | 'setup'): Promise<void> {
  const { value: old = null } = await $.state.get({ plugin: 'orchestra', key: 'typedStart' })
  await $.state.set({ plugin: 'orchestra', key: 'typedStart' }, typePage(old, page))
  if (page === 'start') await $.state.set({ plugin: 'orchestra', key: 'keptAnswers' }, [])
}

/** Run at the start of each turn of the main conversation: a typed page gets its turn, and a `setup` then ends with it. */
export async function noteTurn($: EngineInterface, turnId: string): Promise<void> {
  const { value: typed = null } = await $.state.get({ plugin: 'orchestra', key: 'typedStart' })
  if (typed !== null) await $.state.set({ plugin: 'orchestra', key: 'typedStart' }, beginTurn(typed, turnId))
}

/** Whether a call counts as typed by the person. `origin` is `null` for a tool call of the model's. */
export async function countsAsTyped($: EngineInterface, origin: Call['origin'], operation: string): Promise<boolean> {
  const { value: typed = null } = await $.state.get({ plugin: 'orchestra', key: 'typedStart' })
  return isTypedCall(origin, typed, operation)
}

// Taking the folder

/** What a call is about to work on: a new work, one it names, or whichever stands in this folder. */
export type Goal = { readonly kind: 'new' | 'here' } | { readonly kind: 'named'; readonly work: string }

/** Whether a call may go on in its folder. */
export type Settled =
  /**
   * `work` is the one to take the folder for with `takeFolder`, and `null` for a new one, which `open` names itself, and
   * where no work stands here, so that nothing is taken. `note` is the sentence on the work last worked on there, or
   * `null` where there is nothing to say.
   */
  | { readonly kind: 'free'; readonly work: string | null; readonly note: string | null }
  /** The person was asked and said no. Nothing is changed, `answer` says where the work goes on, and the call ends with 1. */
  | { readonly kind: 'no'; readonly answer: string }
  | { readonly kind: 'declined'; readonly refusal: Refusal }

/**
 * Settles the folder, with one question to the person where the other conversation is still at work. The registry calls
 * it with `here` for each call that changes `the work`; `begin` and `open` call it themselves.
 */
export async function settleFolder($: EngineInterface, call: Call, goal: Goal): Promise<Settled> {
  const held = await readHeld($, call)
  const { value: heldWork = null } = await $.state.get({ plugin: 'orchestra', key: 'heldWork' })
  if (held.kind === 'missing') return free(goal, null)
  if (held.kind === 'unreadable') {
    if (held.file.cause !== 'broken') return decline(holderStrings.shut(held.file))
    // A damaged file names nobody, which leaves open which work stands here and whether somebody is at work on it.
    const isOpenQuestion = !call.isTyped || (heldWork === null && goal.kind === 'here')
    return isOpenQuestion ? decline(holderStrings.damaged(held.file)) : free(goal, heldWork)
  }
  if (held.value.conversation === call.place.conversation) return free(goal, held.value.work)
  return settleBeside($, call, goal, held.value, heldWork !== null)
}

async function settleBeside(
  $: EngineInterface,
  call: Call,
  goal: Goal,
  held: Held,
  hasHeld: boolean,
): Promise<Settled> {
  const folder = workFolder(call.place.roots, held.work)
  const record = await readJson($, workFile(folder), asWork)
  if (record.kind === 'missing') return free(goal, null)
  if (record.kind === 'unreadable') {
    if (record.file.cause !== 'broken') return decline(holderStrings.shut(record.file))
    if (!isForOther(goal, held)) return decline(holderStrings.brokenWork(held.work, record.file))
  }
  // What a damaged record says of an end is not known, so its session counts as open.
  const work: Work | null = record.kind === 'found' ? record.value : null
  const isFinished = work !== null && work.end !== null
  if (isFinished && goal.kind === 'here') return free(goal, null)

  const open = work === null ? null : findOpenSession(work)
  const isOpen = work === null || open !== null
  if (!call.isTyped && (isOpen || hasHeld)) {
    return decline(isOpen ? holderStrings.declined(held.title) : holderStrings.gaveUp(held.work, held.title))
  }
  const session = open ?? work?.sessions.at(-1)
  const agents = await readEntries($, agentsFolder(folder), asHelper)
  const all = agents.items.map((entry) => entry.value)
  const helpers = all.filter((helper) => helper.session === session?.name)
  const { value: yes = null } = await $.state.get({ plugin: 'orchestra', key: 'folderYes' })
  const hasYes = yes?.workspaceKey === call.place.workspaceKey && yes.conversation === held.conversation
  const isSettled = !isOpen || hasYes || isClearedFrom(held.conversation)
  const other = isSettled ? null : await findListed($, held.conversation)
  const title = other?.name ?? held.title
  if (other !== null && other.status !== 'idle') {
    const running = helpers.filter((helper) => helper.state === 'running').map((helper) => helper.name)
    return askPerson($, call, goal, { ...held, title }, other.status ?? 'unknown', running)
  }
  // Nobody steps back from a finished work.
  if (isFinished) return free(goal, null)
  const lines = await readLines($, logFolder(folder), asLogLine, 1)
  const at = lines.items.at(-1)?.at ?? null
  // The window of a cleared conversation is this one, and its agents go on and report here.
  const note = isClearedFrom(held.conversation)
    ? holderStrings.cleared(held.work, at)
    : holderStrings.lastWorkedOn({
        work: held.work,
        title,
        at,
        helpers: helpers.filter((helper) => hasNotReported(helper) && !isTakenUp(helper, all)).map((helper) => helper.name),
      })
  return { ...free(goal, held.work), note }
}

/** In milliseconds. The list took 0.4 to 1.1 seconds on Windows and up to 6 in WSL. */
const limit = 10_000

/** What Claude Code lists of a conversation that runs. Without an answer from it every field is missing. */
interface Listed {
  readonly sessionId?: string
  readonly name?: string
  /** `busy` also while an agent works in the background, and `waiting` while a question to the person stands open. */
  readonly status?: 'busy' | 'waiting' | 'idle'
}

/**
 * The conversation in the list Claude Code gives of those that run, or `null` where it is over:
 * https://code.claude.com/docs/en/agent-view, "List sessions as JSON".
 */
async function findListed($: EngineInterface, conversation: string): Promise<Listed | null> {
  try {
    const { exitCode, stdout } = await $.process.run([await findClaude($), 'agents', '--json'], { timeoutMs: limit })
    if (exitCode !== 0) return {}
    return (JSON.parse(stdout) as readonly Listed[]).find(({ sessionId }) => sessionId === conversation) ?? null
  } catch {
    return {}
  }
}

async function askPerson(
  $: EngineInterface,
  call: Call,
  goal: Goal,
  held: Held,
  stand: Stand,
  helpers: readonly string[],
): Promise<Settled> {
  const isNew = goal.kind === 'new'
  const question = holderStrings.question({ work: held.work, title: held.title, stand, helpers, isNew })
  const { goOnHere, leaveIt } = holderStrings
  let words = ''
  try {
    words = await $.ui.ask(question, isNew ? [leaveIt, goOnHere] : [goOnHere, leaveIt])
  } catch {
    // Every way of getting no answer arrives as a rejection: Esc, nobody to ask, and don't-ask mode.
  }
  if (words === goOnHere) {
    const yes = { workspaceKey: call.place.workspaceKey, conversation: held.conversation }
    await $.state.set({ plugin: 'orchestra', key: 'folderYes' }, yes)
    // The dialog may have stood open for long. A conversation that came meanwhile gets a question of its own.
    return settleFolder($, call, goal)
  }
  const answer = [holderStrings.goesOnThere(held.work, held.title)]
  if (isNew) answer.push(holderStrings.ownFolder)
  if (words.trim() !== '' && words !== leaveIt) answer.push(holderStrings.yourWords(words))
  return { kind: 'no', answer: answer.join(' ') }
}

const isForOther = (goal: Goal, held: Held): boolean =>
  goal.kind === 'new' || (goal.kind === 'named' && goal.work !== held.work)

/** `standing` is the work that stands in the folder, or `null` for none. */
function free(goal: Goal, standing: string | null): Settled & { kind: 'free' } {
  const work = { new: null, here: standing, named: goal.kind === 'named' ? goal.work : null }[goal.kind]
  return { kind: 'free', work, note: null }
}

const decline = (reason: string): Settled => ({
  kind: 'declined',
  refusal: { reason, instead: null, isPassable: false },
})

/**
 * Takes the folder for a work. It writes this conversation into the folder's file, whole, over an unreadable one too, and
 * also for a work that has no `work.json` yet. Where the work has one, it adds the conversation to the session without a
 * recorded end. It ends a typed `start` and the kept yes, and offers the tools. The log line is the caller's, and so is
 * reading the state again afterwards. `note`, the sentence of `settleFolder`, stands in front of the call's answer from
 * the moment the file names this conversation, whatever comes of the rest.
 *
 * `held` names the file that another program holds: the folder's, and then nothing was changed, or the work's record. By
 * then the folder's file names this conversation, so the next call enters it into the record. `written` means that the
 * folder is taken, though a damaged record lacks the entry.
 */
export async function takeFolder(
  $: EngineInterface,
  scope: Scope & Partial<Pick<Call, 'notes'>>,
  work: string,
  note: string | null = null,
): Promise<Written> {
  const { conversation, roots } = scope.place
  const folder = workFolder(roots, work)
  const held = await readHeld($, scope)
  // Where it stands so already, nobody else has written here, and the title stays.
  const wasNamed = held.kind === 'found' && held.value.conversation === conversation && held.value.work === work
  if (!wasNamed) {
    const mine: Held = { conversation, title: null, work }
    const written = await writeJson($, scope, heldFile(scope.place), mine)
    if (written.kind !== 'written') return written
    if (note !== null) scope.notes?.push(note)
  }
  await keepWork($, work)
  const { value: typed = null } = await $.state.get({ plugin: 'orchestra', key: 'typedStart' })
  // A set-up touches no folder, and it ends with its turn.
  if (typed?.page === 'start') await $.state.set({ plugin: 'orchestra', key: 'typedStart' }, null)
  await $.state.set({ plugin: 'orchestra', key: 'folderYes' }, null)
  await $.state.set({ plugin: 'orchestra', key: 'isReplaced' }, false)
  await setOffered($, true)
  const since = timeAt(await $.clock.now())
  const entered = await changeJson($, scope, workFile(folder), asWork, (old) =>
    old === null ? null : goOnWith(old, { id: conversation, title: null, since }),
  )
  // Nothing is changed in a work that a later orchestra wrote, also where this conversation was named for it already.
  const isNewer = entered.kind === 'unreadable' && entered.file.cause === 'newer'
  // It is stopped where another conversation has been named by now, or Claude Code has given up on the handler.
  if (entered.kind === 'stopped' || entered.kind === 'held' || isNewer) return entered
  await markGone($, scope, work, wasNamed)
  return { kind: 'written' }
}

/**
 * Sets to `stopped` each record of the open session of this work that reads `dispatched` or `running` and whose agent
 * does not run by `runs`, so that nobody waits for an agent that died with an earlier process. One the list names as
 * running, as after a `/clear` in the same process, stays as it is. Run where a conversation goes on with a session, and
 * at each later call of it that changes the work, since a record that another program held then is written now. In such
 * a call (`wasNamed`) one without an id is this conversation's own dispatch on its way, and stays too.
 * What cannot be read or written is one fault, and costs the call nothing.
 */
export async function markGone($: EngineInterface, scope: Scope, work: string, wasNamed = false): Promise<void> {
  await orFault($, { event: 'folder.take', scope, signal: scope.signal }, takeoverStrings.markGone, async () => {
    const missed = await findMissed($, scope, work, wasNamed)
    if (missed !== null) throw new Error(missed)
  })
}

/**
 * Marks as `markGone` says, and gives the cause of the first record that was not marked and that a later call may mark,
 * or `null`. A file that is damaged or that a later orchestra wrote stays so until somebody mends it, and the health
 * block names it, so it is no fault at each call.
 */
async function findMissed($: EngineInterface, scope: Scope, work: string, wasNamed: boolean): Promise<string | null> {
  const record = await readRecord($, scope, work)
  if (record.kind === 'unreadable') return isPassing(record.file) ? record.file.cause : null
  if (record.kind !== 'found' || record.session === null) return null
  const { folder, session: open } = record
  const agents = await readEntries($, agentsFolder(folder), asHelper)
  const causes: string[] = agents.unreadable.filter(isPassing).map(({ cause }) => cause)
  for (const { value } of agents.items) {
    if (value.session !== open.name || !isUnderWay(value) || (await runs($, value))) continue
    if (wasNamed && (value.agentId ?? null) === null) continue
    const marked = await changeJson($, scope, recordFile(folder, value.name), asHelper, (old) =>
      old !== null && isUnderWay(old) ? { state: 'stopped' as const } : null,
    )
    // Another conversation took the folder meanwhile, which is no fault.
    if (marked.kind === 'held' || (marked.kind === 'unreadable' && isPassing(marked.file))) causes.push(marked.kind)
  }
  return causes[0] ?? null
}

/** Whether a file could not be read for a while alone: another program held it, or it did not come back in time. */
const isPassing = ({ cause }: Unreadable): boolean => cause === 'held' || cause === 'slow'

/** The conversation this one was cleared from. It stands here since `$.state` is empty after a clear. */
let clearedFrom: string | null = null

/** Whether this conversation began as the clear of that one, so that it goes on in its place without a question. */
export const isClearedFrom = (conversation: string): boolean => clearedFrom !== null && conversation === clearedFrom

/** Whether this conversation counts as the one the folder's file names: it is that one, or began as its clear. */
export const isHolder = ({ place }: Scope, held: Held): boolean =>
  held.conversation === place.conversation || isClearedFrom(held.conversation)

/** Run at `session.end`. It keeps the id of a conversation that was cleared, and calls nothing: the time is short. */
export function noteEnd(conversation: string, reason: string): void {
  clearedFrom = reason === 'clear' ? conversation : null
}

// The look

/** Where this conversation stands towards the folder. */
export type Standing =
  | { readonly kind: 'holds'; readonly held: Held }
  /** It held the folder and is not named there any more. `by` is `null` where the file is gone, as with its work. */
  | { readonly kind: 'replaced'; readonly by: Held | null }
  /** It never held the folder. */
  | { readonly kind: 'stranger' }
  /** It held the folder, and the file cannot be read now. Nothing is written into the work until it can. */
  | { readonly kind: 'unknown'; readonly file: Unreadable }

/** Reads the folder's file and compares. Which work this conversation held stands in `$.state`, so it lists no works. */
export async function look($: EngineInterface, scope: Scope): Promise<Standing> {
  const held = await readHeld($, scope)
  if (held.kind === 'found' && held.value.conversation === scope.place.conversation) {
    return { kind: 'holds', held: held.value }
  }
  const { value: heldWork = null } = await $.state.get({ plugin: 'orchestra', key: 'heldWork' })
  if (heldWork === null) return { kind: 'stranger' }
  if (held.kind === 'unreadable') return { kind: 'unknown', file: held.file }
  return { kind: 'replaced', by: held.kind === 'found' ? held.value : null }
}
