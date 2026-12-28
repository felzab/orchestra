// The person's stop: it stops every agent of orchestra's that runs, keeps each one's tree, and from then on holds every
// dispatch and every message that would start an ended agent again, until the person goes on.
//
// The stop stands in the record of the work's open session as `stoppedAt`, so that it outlasts a reload and the process.
// It changes no part of the work a conversation must take the folder for: called where another conversation holds the
// folder, it changes nothing and names that conversation, unless this one began as that one's clear.
import type { EngineInterface } from 'claude-code'
import { findOpenSession, hasNotReported, isTakenUp } from '../core/holder.ts'
import { succeedsIn } from '../core/order.ts'
import { agentsFolder, briefFile, workFile, workFolder } from '../core/paths.ts'
import { asHelper, asWork, type LedgerEntry, type Session } from '../core/records.ts'
import { timeAt } from '../core/time.ts'
import type { Call, DispatchHold, JsonObject, Operation, Outcome, Scope, Unreadable, Written } from '../core/types.ts'
import { makeScope } from '../events/session.ts'
import { findRunning, isOwnType, mayBeCheck, stopRunning } from '../io/agents.ts'
import { isClearedFrom, look, readHeld, takeFolder } from '../io/holder.ts'
import { closeEntry, readOpen } from '../io/ledger.ts'
import { logLine } from '../io/log.ts'
import { changeJson, readEntries, readJson, readText } from '../io/store.ts'
import { unlandedWork } from '../io/unlanded.ts'
import { isWeekHeld } from '../io/week-held.ts'
import { endUnreadable, endUntaken, endUnwritten, nameFile, ran, refuse, step } from '../io/work.ts'
import { isClosedByStart } from '../text/dispatch.ts'
import { stopSteps, stopTexts } from '../text/stop.ts'
import { workTexts } from '../text/work.ts'
import type { Run } from './do.ts'
import { endBeside } from './estimate.ts'
import { tellFault } from './sections.ts'
import { weekHold } from './week-hold.ts'

/** What the registry's entry of `stop` says, from which its reply and the page of commands take it. */
export interface StopWords {
  /** The reply's last sentence. */
  readonly atOnce: string
  /** What becomes of the work of the agents that were stopped, by their number. */
  readonly kept: (count: number) => string
  /** In place of `kept` where no agent was stopped. */
  readonly noneStarts: string
  readonly howToGoOn: string
  /** What the stop button does and what the command does. The page alone says it, as it does `afterTurn`. */
  readonly button: string
  /** When a command counts that is typed while a turn runs. */
  readonly afterTurn: string
  /** The two steps of a change of account, for `/orchestra:stop finish` and the end of the last agent after it. */
  readonly steps: string
}

export function stop($: EngineInterface, words: StopWords): Operation {
  return {
    name: 'stop',
    summary: stopTexts.summary,
    input: {
      type: 'object',
      properties: {
        finish: { type: 'boolean', description: stopTexts.finish },
        goOn: { type: 'boolean', description: stopTexts.goOn },
      },
      additionalProperties: false,
    },
    callers: ['coordinator'],
    changes: 'outside the work',
    handler: (call) => runStop($, call, words),
    byHand: [
      "Stop each of orchestra's agents that runs with Claude Code's own TaskStop, or, before a change of account, let each one end by itself.",
      'Make no Agent call and send no message to an agent that has ended, until the person says to go on.',
    ],
  }
}

/** The open session of the work this conversation holds, with the work's name and folder. */
interface Live {
  readonly work: string
  readonly folder: string
  readonly session: Session
}

/** Where the conversation stands towards a stop. */
type Found =
  | { readonly kind: 'live'; readonly live: Live }
  /** No work stands in the folder with an open session. */
  | { readonly kind: 'none' }
  /** Another conversation holds the folder, and its work's session is open. */
  | {
      readonly kind: 'elsewhere'
      readonly work: string
      readonly conversation: string
      readonly title: string | null
      readonly stoppedAt: string | null
    }
  | { readonly kind: 'unreadable'; readonly file: Unreadable }

async function findLive($: EngineInterface, scope: Scope): Promise<Found> {
  const standing = await look($, scope)
  if (standing.kind === 'unknown') return { kind: 'unreadable', file: standing.file }
  const held = standing.kind === 'holds' ? { kind: 'found' as const, value: standing.held } : await readHeld($, scope)
  if (held.kind === 'unreadable') return { kind: 'unreadable', file: held.file }
  if (held.kind === 'missing') return { kind: 'none' }
  const { work, title, conversation } = held.value
  const folder = workFolder(scope.place.roots, work)
  const record = await readJson($, workFile(folder), asWork)
  if (record.kind === 'unreadable') return { kind: 'unreadable', file: record.file }
  const session = record.kind === 'found' ? findOpenSession(record.value) : null
  if (session === null) return { kind: 'none' }
  return standing.kind === 'holds'
    ? { kind: 'live', live: { work, folder, session } }
    : { kind: 'elsewhere', work, conversation, title, stoppedAt: session.stoppedAt }
}

/**
 * When the person's stop was set in the open session of the work that stands in this folder, or `null` where none stands.
 * The stop is the session's, so it counts whichever conversation holds the folder. It throws where that cannot be read,
 * since nobody then knows whether the stop stands.
 */
async function readStoppedAt($: EngineInterface, scope: Scope): Promise<string | null> {
  const found = await findLive($, scope)
  switch (found.kind) {
    case 'unreadable':
      throw new Error(found.file.cause)
    case 'none':
      return null
    case 'elsewhere':
      return found.stoppedAt
    case 'live':
      return found.live.session.stoppedAt
  }
}

async function runStop($: EngineInterface, call: Call, words: StopWords): Promise<Outcome> {
  const { finish = false, goOn = false } = call.input as JsonObject & {
    readonly finish?: boolean
    readonly goOn?: boolean
  }
  // A model can start a script, so a script may stop and may not lift the stop, as `config` keeps the person's guards.
  if (goOn && call.caller === 'person' && !call.isTyped) return refuse(stopTexts.notByScript)
  const before = await step(stopSteps.work, () => findLive($, call))
  // The conversation this one was cleared from goes on here without a question, as `begin` takes it.
  const isCleared = before.kind === 'elsewhere' && isClearedFrom(before.conversation)
  if (isCleared) {
    const taken = endUntaken(await step(stopSteps.take, () => takeFolder($, call, before.work)))
    if (taken !== null) return taken
    await logLine($, call, 'wentOn', { operation: 'stop' })
  }
  const found = isCleared ? await step(stopSteps.work, () => findLive($, call)) : before
  switch (found.kind) {
    case 'unreadable':
      return endUnreadable(found.file)
    case 'none':
      return ran([stopTexts.noSession])
    case 'elsewhere':
      return { kind: 'failed', text: stopTexts.elsewhere(found.work, found.title) }
    case 'live':
      if (!goOn) return hold($, call, found.live, { finish, words })
      return goOnHere($, call, found.live)
  }
}

/**
 * Lifts the stop by `goOn`. The model can call it unasked, as it can `override`, so the person sees each lift it made. Whoever
 * goes on so reads whether the end they were told still holds, as a typed start says it.
 */
async function goOnHere($: EngineInterface, call: Call, live: Live): Promise<Outcome> {
  const lifted = await lift($, call, live.folder)
  if (lifted === null) return ran([stopTexts.noStop])
  if (lifted.isLifted && call.caller === 'coordinator') $.ui.log(stopTexts.liftedByClaude)
  if (!lifted.isLifted) return lifted.outcome
  const left = await step(stopSteps.left, () => nameLeft($, call, live)).catch((error: unknown) => {
    if (call.signal.aborted) throw error
    return tellFault($, call, error, call, 'stop')
  })
  return { ...lifted.outcome, text: ran([lifted.outcome.text, left, await endBeside($, call, 'stop')]).text }
}

/**
 * The agents of the session that ended before they reported and left work in Git, in the words of `begin`, or `null` where
 * there is none. One that a waiting message or order takes up already is named by that entry of the ledger.
 */
async function nameLeft($: EngineInterface, call: Call, { work, folder, session }: Live): Promise<string | null> {
  const [{ items: agents }, { items: entries }, unlanded] = await Promise.all([
    readEntries($, agentsFolder(folder), asHelper),
    readOpen($, call),
    unlandedWork($, call, work),
  ])
  const taken = entries.flatMap(({ kind, agent }) => (kind === 'message' && agent !== undefined ? [agent] : []))
  for (const { kind, agent } of entries) {
    if (kind !== 'dispatch' || agent === undefined) continue
    const order = await readText($, briefFile(folder, agent))
    if (order.kind === 'found') taken.push(succeedsIn(order.value) ?? '')
  }
  const helpers = agents.map(({ value }) => value)
  const left = helpers.filter(
    (one) =>
      one.session === session.name &&
      // Whoever reads for the end has the session as its item, and `end` sends it out again.
      one.item !== session.name &&
      hasNotReported(one) &&
      unlanded.some(({ agent, isRunning }) => agent === one.name && !isRunning) &&
      !taken.includes(one.name) &&
      !isTakenUp(one, helpers),
  )
  return left.length === 0 ? null : workTexts.helpers(work, left)
}

/**
 * Sets the stop, and stops the agents that run, but with `finish`, which lets them end by themselves before a change of
 * account. Whether the stop is such a one stands beside it as `isSwitching`, which each call sets anew, so that the
 * end of the last agent tells the person.
 */
async function hold(
  $: EngineInterface,
  call: Call,
  { work, folder }: Live,
  { finish, words }: { readonly finish: boolean; readonly words: StopWords },
): Promise<Outcome> {
  const at = timeAt(await $.clock.now())
  const written = await step(stopSteps.write, () =>
    changeJson($, call, workFile(folder), asWork, (old) => {
      const open = old === null ? null : findOpenSession(old)
      if (old === null || open === null) return null
      const stopped = { ...open, stoppedAt: at, isSwitching: finish }
      return { sessions: old.sessions.map((one) => (one === open ? stopped : one)) }
    }),
  )
  // Nothing may be stopped that nothing then keeps from starting again.
  const unwritten = endUnwritten(written)
  if (unwritten !== null) return unwritten
  // A start the person typed before the stop is not their word to go on, which `begin` would take it for.
  await $.state.set({ plugin: 'orchestra', key: 'typedStart' }, null)
  const logged = await logLine($, call, 'stopped', { finish })

  const faults = [endUnwritten(logged)?.text ?? null]
  if (finish) {
    const running = await step(stopSteps.agents, () => findRunning($, work, folder))
    const names = running.agents.map(({ name }) => name)
    const isAllRead = running.unreadable.length === 0
    // That none runs is said only where every file was read.
    const said =
      names.length === 0 && isAllRead
        ? [stopTexts.canChange]
        : [
            names.length > 0 ? stopTexts.finishing(names) : stopTexts.startsNone,
            ...unread(running.unreadable),
            names.length > 0 ? stopTexts.untilLast(names.length) : null,
          ]
    // Staying with this account comes after the steps, so that "Then" follows the change it leads to.
    const answer = ran([...said, ...faults, `${stopTexts.then}\n${words.steps}`, stopTexts.goOnAfterAll])
    return !isAllRead || faults.some((one) => one !== null) ? { ...answer, kind: 'failed' } : answer
  }
  const stopped = await step(stopSteps.agents, () => stopRunning($, work, folder))
  const { unstopped, unreadable } = stopped
  const ended = stopped.ended.map(({ name }) => name)
  const isWhole = unstopped.length === 0 && unreadable.length === 0
  // That none ran is said only where every file was read and none ran: else what was not stopped, or not read, is said.
  const isNoneSeen = ended.length === 0 && isWhole
  const said = [
    ended.length > 0 ? stopTexts.stopped(ended) : isNoneSeen ? stopTexts.noneRan : null,
    ...unstopped.map(({ name, reason }) => stopTexts.unstopped(name, reason)),
    ended.length === 0 ? words.noneStarts : words.kept(ended.length),
  ]
  const answer = ran([...said, words.howToGoOn, ...unread(unreadable), ...faults, words.atOnce])
  return isWhole && faults.every((one) => one === null) ? answer : { ...answer, kind: 'failed' }
}

/** Each file that could not be read, and then that an agent it belongs to may still be at work. */
const unread = (files: readonly Unreadable[]): readonly string[] =>
  files.length === 0 ? [] : [...files.map(nameFile), stopTexts.mayWork]

/**
 * Lifts the stop in the work of this folder, which this conversation holds: empties `stoppedAt`, logs it, and names what
 * waited for it. `null` where no stop stood. `goOn` calls it, and `begin` where it takes the folder for a typed start.
 */
export async function liftStop(
  $: EngineInterface,
  scope: Scope,
  folder: string,
): Promise<(Outcome & { kind: 'ran' | 'failed' }) | null> {
  return (await lift($, scope, folder))?.outcome ?? null
}

/** As `liftStop`, and whether the stop was lifted, which a reply that failed afterwards does not say. */
async function lift(
  $: EngineInterface,
  scope: Scope,
  folder: string,
): Promise<{ readonly outcome: Outcome & { kind: 'ran' | 'failed' }; readonly isLifted: boolean } | null> {
  // Set within the change, which may run again where another program held the file.
  const change = { wasSet: false }
  const written = await step(stopSteps.write, () =>
    changeJson($, scope, workFile(folder), asWork, (old) => {
      const open = old === null ? null : findOpenSession(old)
      change.wasSet = old !== null && open !== null && open.stoppedAt !== null
      if (old === null || open === null || !change.wasSet) return null
      const lifted = { ...open, stoppedAt: null, isSwitching: false }
      return { sessions: old.sessions.map((one) => (one === open ? lifted : one)) }
    }),
  )
  const unwritten = endUnwritten(written)
  if (unwritten !== null) return { outcome: unwritten, isLifted: false }
  if (!change.wasSet) return null
  const logged = endUnwritten(await logLine($, scope, 'stopLifted', {}))
  const { items } = await step(stopSteps.ledger, () => readOpen($, scope))
  // What waited for a free place or for the week was named at no end while the stop stood. While the week holds new agents
  // a start is named only where the week's own hold lets that one through: any other, made again now, would be held once
  // more and stand in the ledger twice. The end of a turn names it once the week is free.
  const isHeld = await step(stopSteps.week, () => isWeekHeld($, scope))
  const come = isHeld ? ['go-on'] : ['go-on', 'slot', 'reset']
  const waiting: LedgerEntry[] = []
  for (const entry of items.filter(({ trigger = '' }) => come.includes(trigger))) {
    const isFree = !isHeld || entry.kind === 'action'
    if (isFree || (await step(stopSteps.week, () => weekHold($).ask(scope, entry.agent ?? ''))) === null) waiting.push(entry)
  }
  // Named now, a dispatch that no start closes waits for nothing more. An action stays open until it is settled.
  const closes: (Written | null)[] = []
  for (const { id } of waiting.filter((entry) => entry.kind === 'dispatch' && !isClosedByStart(entry))) {
    closes.push(await step(stopSteps.ledger, () => closeEntry($, scope, id, 'named', stopTexts.namedAtGoOn)))
  }
  const unclosed = closes.map(endUnwritten).find((one) => one !== null)
  const answer = ran([
    isHeld ? stopTexts.liftedWhileHeld : stopTexts.lifted,
    waiting.length === 0 ? null : stopTexts.waited(waiting),
    logged?.text ?? null,
    unclosed?.text ?? null,
  ])
  const isWhole = logged === null && unclosed === undefined
  return { outcome: isWhole ? answer : { ...answer, kind: 'failed' }, isLifted: true }
}

/** The person's stop, as an entry of the list the dispatch asks. */
export function stopHold($: EngineInterface): DispatchHold {
  return {
    name: "the person's stop",
    ask: async (scope, agent) => {
      const stoppedAt = await step(stopSteps.work, () => readStoppedAt($, scope))
      return stoppedAt === null ? null : { trigger: 'go-on', sentence: stopTexts.held(agent === '' ? 'it' : agent) }
    },
  }
}

/**
 * For the `.catch` of a dispatch, or of a start by a message, whose handler broke before it went on: the refusal where the
 * agent is of orchestra's types and the person's stop stands, and otherwise `null`, also where that cannot be read. It
 * never throws.
 */
export async function refusalWhileStopped(
  $: EngineInterface,
  { type, name }: { readonly type: unknown; readonly name: unknown },
  run: Pick<Run, 'signal' | 'budget'>,
  refusal: string,
): Promise<string | null> {
  if (!isOwnType(type) && !mayBeCheck(type, name)) return null
  try {
    const scope = await makeScope($, run)
    return (await readStoppedAt($, scope)) === null ? null : refusal
  } catch {
    return null
  }
}
