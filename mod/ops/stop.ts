// The person's stop: it stops every agent of orchestra's that runs, keeps each one's tree, and from then on holds every
// dispatch and every message that would start an ended agent again, until the person goes on.
//
// The stop stands in the record of the work's open session as `stoppedAt`, so that it outlasts a reload and the process.
// It changes no part of the work a conversation must take the folder for: called where another conversation holds the
// folder, it changes nothing and names that conversation, unless this one began as that one's clear.
import type { EngineInterface } from 'claude-code'
import { findOpenSession } from '../core/holder.ts'
import { logFolder, workFile, workFolder } from '../core/paths.ts'
import { asLogLine, asWork, type LogLine, type Session } from '../core/records.ts'
import { timeAt } from '../core/time.ts'
import type { Call, DispatchHold, JsonObject, Operation, Outcome, Scope, Unreadable } from '../core/types.ts'
import { makeScope } from '../events/session.ts'
import { findRunning, isOwnType, stopRunning } from '../io/agents.ts'
import { isClearedFrom, look, readHeld, takeFolder } from '../io/holder.ts'
import { readOpen } from '../io/ledger.ts'
import { logLine } from '../io/log.ts'
import { changeJson, readJson, readLines } from '../io/store.ts'
import { endUnreadable, endUntaken, endUnwritten, nameFile, ran, refuse, step } from '../io/work.ts'
import { stopSteps, stopTexts } from '../text/stop.ts'
import type { Run } from './do.ts'

/** What the registry's entry of `stop` says, from which its reply and the page of commands take it. */
export interface StopWords {
  /** The reply's last sentence. */
  readonly atOnce: string
  /** How Claude Code itself stops agents, for the page of commands. */
  readonly waysOfClaudeCode: string
  /** The two steps of a change of account, for `/orchestra:switch` and the end of the last agent after it. */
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
    findMisfit: ({ finish, goOn }) => (finish === true && goOn === true ? stopTexts.finishWithGoOn : null),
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
  // The conversation this one was cleared from goes on here without a question, as `begin` takes it for a typed start:
  // for a typed stop and for `goOn`, and not for a stop the model made unasked.
  const isCleared = before.kind === 'elsewhere' && (call.isTyped || goOn) && isClearedFrom(before.conversation)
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
      return goOnHere($, call, found.live.folder)
  }
}

/** Lifts the stop by `goOn`. The model can call it unasked, as it can `override`, so the person sees each lift it made. */
async function goOnHere($: EngineInterface, call: Call, folder: string): Promise<Outcome> {
  const lifted = await lift($, call, folder)
  if (lifted === null) return ran([stopTexts.noStop])
  if (lifted.isLifted && call.caller === 'coordinator') $.ui.log(stopTexts.liftedByClaude)
  return lifted.outcome
}

/**
 * Sets the stop, where none stands, and stops the agents that run, but with `finish`, which lets them end by themselves
 * before a change of account. A stop without it, while one with it stands, gives the steps of that change too.
 */
async function hold(
  $: EngineInterface,
  call: Call,
  { work, folder }: Live,
  { finish, words: { atOnce, steps } }: { readonly finish: boolean; readonly words: StopWords },
): Promise<Outcome> {
  const at = timeAt(await $.clock.now())
  // Set within the change, which may run again where another program held the file. `standing` is the stop's time where
  // one stood before.
  const change: { isSet: boolean; standing: string | null } = { isSet: false, standing: null }
  const written = await step(stopSteps.write, () =>
    changeJson($, call, workFile(folder), asWork, (old) => {
      const open = old === null ? null : findOpenSession(old)
      change.standing = open?.stoppedAt ?? null
      change.isSet = old !== null && open !== null && open.stoppedAt === null
      if (old === null || !change.isSet) return null
      return { sessions: old.sessions.map((one) => (one === open ? { ...one, stoppedAt: at } : one)) }
    }),
  )
  // Nothing may be stopped that nothing then keeps from starting again.
  const unwritten = endUnwritten(written)
  if (unwritten !== null) return unwritten
  // A start the person typed before the stop is not their word to go on, which `begin` would take it for.
  await $.state.set({ plugin: 'orchestra', key: 'typedStart' }, null)
  // The line that set the stop carries its time, so that a later stop, which leaves it as it is, is not taken for it.
  const logged = await logLine($, call, 'stopped', { finish, ...(change.isSet ? { at } : {}) })

  const faults = [endUnwritten(logged)?.text ?? null]
  if (finish) {
    const running = await step(stopSteps.agents, () => findRunning($, work, folder))
    const names = running.agents.map(({ name }) => name)
    // That none runs is said only where every file was read.
    const isNoneSeen = names.length === 0 && running.unreadable.length === 0
    const said = isNoneSeen
      ? [stopTexts.canChange]
      : [
          names.length > 0 ? stopTexts.finishing(names) : stopTexts.startsNone,
          ...unread(running.unreadable),
          names.length > 0 ? stopTexts.untilLast(names.length) : stopTexts.goOnAfterAll,
        ]
    const answer = ran([...said, ...faults, `${stopTexts.then}\n${steps}`])
    return running.unreadable.length > 0 || faults.some((one) => one !== null) ? { ...answer, kind: 'failed' } : answer
  }
  // A stop that stood came with `finish` where the line that set it says so.
  const { standing } = change
  const before = standing === null ? null : await step(stopSteps.log, () => readStop($, folder, standing))
  if (before?.kind === 'unreadable') faults.push(nameFile(before.file))
  const toChange = before?.kind === 'found' && before.isFinish ? `${stopTexts.toChange}\n${steps}` : null
  const { ended, unstopped, unreadable } = await step(stopSteps.agents, () => stopRunning($, call, work, folder))
  // That none ran is said only where every file was read and none ran: else what was not stopped, or not read, is said.
  const isNoneSeen = ended.length === 0 && unstopped.length === 0 && unreadable.length === 0
  const said = [
    ended.length > 0 ? stopTexts.stopped(ended) : isNoneSeen ? stopTexts.noneRan : null,
    ...unstopped.map(({ name, reason }) => stopTexts.unstopped(name, reason)),
    ended.length === 0 ? stopTexts.noneStarts : stopTexts.kept(ended.length),
  ]
  const answer = ran([...said, stopTexts.howToGoOn, ...unread(unreadable), ...faults, toChange, atOnce])
  const isWhole = unstopped.length === 0 && unreadable.length === 0 && faults.every((one) => one === null)
  return isWhole ? answer : { ...answer, kind: 'failed' }
}

/** What the log says of the stop set at a time: whether it came with `finish`, and whether a stop without it followed. */
type StopRead =
  | { readonly kind: 'found'; readonly isFinish: boolean; readonly isStoppedSince: boolean }
  | { readonly kind: 'unreadable'; readonly file: Unreadable }

/**
 * Reads the log of the work of this folder for the line of the call that set the stop of `stoppedAt`, which carries the
 * same time. Where no such line stands, as where the log was lost, the stop counts as one without `finish`.
 */
export async function readStop($: EngineInterface, folder: string, stoppedAt: string): Promise<StopRead> {
  const { items, unreadable } = await readLines($, logFolder(folder), asLogLine)
  const set = items.findIndex(({ kind, at }) => kind === 'stopped' && at === stoppedAt)
  const [shut] = unreadable
  if (set === -1 && shut !== undefined) return { kind: 'unreadable', file: shut }
  const isPlain = ({ kind, finish }: LogLine): boolean => kind === 'stopped' && finish !== true
  return {
    kind: 'found',
    isFinish: items[set]?.finish === true,
    isStoppedSince: set !== -1 && items.slice(set + 1).some(isPlain),
  }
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
      if (old === null || !change.wasSet) return null
      return { sessions: old.sessions.map((one) => (one === open ? { ...one, stoppedAt: null } : one)) }
    }),
  )
  const unwritten = endUnwritten(written)
  if (unwritten !== null) return { outcome: unwritten, isLifted: false }
  if (!change.wasSet) return null
  const logged = endUnwritten(await logLine($, scope, 'stopLifted', {}))
  const ledger = await step(stopSteps.ledger, () => readOpen($, scope))
  const waiting = ledger.items.filter(({ trigger }) => trigger === 'go-on')
  const answer = ran([
    stopTexts.lifted,
    waiting.length === 0 ? null : stopTexts.waited(waiting),
    ...ledger.unreadable.map(nameFile),
    logged?.text ?? null,
  ])
  const isWhole = logged === null && ledger.unreadable.length === 0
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
  type: unknown,
  run: Pick<Run, 'signal' | 'budget'>,
  refusal: string,
): Promise<string | null> {
  if (!isOwnType(type)) return null
  try {
    const scope = await makeScope($, run)
    return (await readStoppedAt($, scope)) === null ? null : refusal
  } catch {
    return null
  }
}
