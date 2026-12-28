// The stop at the person's share of the week, as a turn's end and a conversation that builds by itself meet it, and the
// timer that goes on after the reset.
import type { EngineInterface } from 'claude-code'
import { heldStarts, liesStill } from '../core/due.ts'
import type { Scope } from '../core/types.ts'
import { tellWhileAway } from '../io/away.ts'
import { readSettings } from '../io/config.ts'
import { findLiveSession, type Live } from '../io/holder.ts'
import { noteStand, readStand, type WeekStand } from '../io/week-held.ts'
import { dueTexts } from '../text/due.ts'
import { goOnStep, weekStopTexts } from '../text/week-stop.ts'
import { readDue } from './due.ts'
import { makeScope } from './session.ts'
import { askPart } from './turn.ts'

const toldDue = { plugin: 'orchestra', key: 'toldDue' } as const

/** How far ahead a reset may lie for the session to go on by itself, in milliseconds. */
const longest = 24 * 60 * 60_000
/** How long after the reset it goes on, since this computer's clock may be ahead of Anthropic's. */
const margin = 60_000

/** Milliseconds from now to the reset, where it lies at most 24 hours ahead, or else `null`. */
export async function untilReset($: EngineInterface, resetsAt: string | null): Promise<number | null> {
  const wait = Date.parse(resetsAt ?? '') - (await $.clock.now())
  return wait >= 0 && wait <= longest ? wait : null
}

/** Whether the work goes on at the reset without a message: as the person set it, and where the timer can wait for it. */
export async function goesOnByItself($: EngineInterface, { continueAfterReset, resetsAt }: WeekStand): Promise<boolean> {
  return continueAfterReset && (await untilReset($, resetsAt)) !== null
}

/** What each key of `toldDue` on this week begins with. */
const weekOf = ({ resetsAt }: WeekStand): string => `week ${resetsAt ?? ''} `

/**
 * Run after every turn of the main conversation. It gives the text on the stop, or `null`, and always `null` where the
 * turn did not end with an answer, since nothing is said then: at the limit itself, where every turn fails, a person who
 * is away is notified and no more. What it notes in `toldDue` counts as told only once the text went in: `noteTurnEnd`
 * takes the note back otherwise.
 *
 * At or above the stop the message on it comes once no agent runs, once for each reset of the week and each stop, since a
 * person who raised theirs has to hear of the new one. It comes once more where the session was to go on by itself after the
 * reset and cannot, and where it can after all. Where the week began anew before the message came, one text says that the
 * work waits for the person. None comes where no agent waits to start.
 */
export async function weekLine(
  $: EngineInterface,
  scope: Scope,
  live: Live,
  isAnswered: boolean,
): Promise<string | null> {
  const stand = await readStand($, scope)
  timer?.cancel()
  timer = null
  const isReached = stand !== null && stand.share >= stand.stop
  if (stand === null || !(isReached || stand.isHeld)) return null
  await noteStand($, stand)
  const wait = isReached ? await untilReset($, stand.resetsAt) : null
  if (wait !== null) setTimer($, scope.place.conversation, wait)

  const ofWeek = weekOf(stand)
  const { value: before = [] } = await $.state.get(toldDue)
  // What an earlier week was told says nothing of this one.
  const told = before.filter((key) => !isReached || !key.startsWith('week ') || key.startsWith(ofWeek))
  if (told.length < before.length) await $.state.set(toldDue, told)
  const isAtLimit = stand.isHeld && stand.share >= 100
  if (!isAnswered && !isAtLimit) return null
  const found = await findMessage($, scope, live, { stand, isNear: wait !== null, told })
  if (found === null) return null
  if (stand.isHeld) await tellWhileAway($, scope, 'week', weekStopTexts.phone(live.work, stand, stand.continueAfterReset && wait !== null))
  if (!isAnswered) return null
  await $.state.set(toldDue, [...found.told])
  return weekStopTexts.passOn(found.message)
}

/**
 * The message on the stop where it is due as a session starts, or `null`. It counts as told, so the end of that turn does
 * not say it again.
 */
export async function takeStopMessage($: EngineInterface, scope: Scope, stand: WeekStand): Promise<string | null> {
  const live = await findLiveSession($, scope)
  if (live === null || !stand.isHeld || stand.share < stand.stop) return null
  const { value: told = [] } = await $.state.get(toldDue)
  const isNear = (await untilReset($, stand.resetsAt)) !== null
  const found = await findMessage($, scope, live, { stand, isNear, told })
  if (found !== null) await $.state.set(toldDue, [...found.told])
  return found?.message ?? null
}

/**
 * Run where a window of the account's has moved, which Claude Code says of itself with the reply that brought it. At or
 * above the stop the conversation hears the message on the stop while its turn still runs, since nothing it does asks the
 * week. A row of the conversation goes out with the next request of the turn, behind the results of its calls
 * (`SessionAppendArgs` in Claude Code's declarations). It counts as told as at a turn's end, so that neither says it again.
 */
export async function stopBuilding($: EngineInterface, scope: Scope): Promise<void> {
  const stand = await readStand($, scope)
  if (stand === null || !stand.isHeld || stand.share < stand.stop) return
  const live = await findLiveSession($, scope)
  if (live === null) return
  const { value: told = [] } = await $.state.get(toldDue)
  const isNear = (await untilReset($, stand.resetsAt)) !== null
  const found = await findMessage($, scope, live, { stand, isNear, told, isTurnRunning: true })
  if (found === null) return
  const text = weekStopTexts.stopBuilding(found.message)
  const { deny } = await $.session.append({ message: { type: 'user', content: [{ type: 'text', text }] } })
  if (deny !== undefined) return
  await $.state.set(toldDue, [...found.told])
  await tellWhileAway($, scope, 'week', weekStopTexts.phone(live.work, stand, stand.continueAfterReset && isNear))
}

interface Told {
  readonly stand: WeekStand
  /** Whether the reset lies at most 24 hours ahead. */
  readonly isNear: boolean
  /** What `toldDue` holds. */
  readonly told: readonly string[]
  /** Whether the conversation is at work itself, so that something is left whoever runs and whatever waits. */
  readonly isTurnRunning?: boolean
}

/** What the person is to hear now of the week, with what `toldDue` holds once they have, or `null`. */
async function findMessage(
  $: EngineInterface,
  scope: Scope,
  live: Live,
  { stand, isNear, told, isTurnRunning = false }: Told,
): Promise<{ readonly told: readonly string[]; readonly message: string } | null> {
  if (!stand.isHeld || live.session.stoppedAt !== null) return null
  const isReached = stand.share >= stand.stop
  const ofWeek = weekOf(stand)
  const ofStop = `at ${String(stand.stop)}`
  // Of what was said of the reset the last counts, so that it is put right each time it no longer holds.
  const isFar = stand.continueAfterReset && stand.resetsAt !== null && !isNear
  // That the work waits names no reset, since the week that held it is over by then, so the next stop takes it out.
  const key = isReached ? `${ofWeek}stopped ${isFar ? 'far ' : ''}${ofStop}` : `week waits ${ofStop}`
  const isMessage = (one: string): boolean => one.includes(' stopped ') && one.endsWith(ofStop)
  if ((!isReached && told.some(isMessage)) || told.includes(key)) return null
  if (!isTurnRunning) {
    const { running, session, entries } = await readDue($, scope, live)
    if (running.length > 0 || heldStarts({ session, entries }).length === 0) return null
  }
  const message = isReached ? weekStopTexts.stopped(stand, isNear) : weekStopTexts.waits
  return { told: [...told.filter((one) => !isMessage(one)), key], message }
}

// The timer

/** The one timer. It ends with this copy of the program, and nothing then goes on by itself. */
let timer: { readonly cancel: () => void } | null = null

/** Set whatever `continueAfterReset` says, since the person may turn it on until then. */
function setTimer($: EngineInterface, conversation: string, wait: number): void {
  timer = $.clock.after(wait + margin, () => {
    timer = null
    void goOn($, conversation)
  })
}

/**
 * Begins a turn that sends out what waited, where the conversation the timer was set in still holds the folder, the
 * person lets it go on by itself and has not stopped it, and something is left to start. Whether the week holds is not
 * asked: that turn's first reply brings the new figure, and each start is judged by it.
 */
async function goOn($: EngineInterface, conversation: string): Promise<void> {
  // The signal of the turn's end that set the timer says nothing of this.
  const { signal } = new AbortController()
  await askPart($, { event: 'week.reset', signal }, goOnStep, async () => {
    const scope = await makeScope($, { signal, budget: { remainingMs: 40_000 } })
    // A timer outlives a clear, after which the same program serves another conversation.
    if (scope.place.conversation !== conversation) return
    const live = await findLiveSession($, scope)
    if (live === null || live.session.stoppedAt !== null) return
    if ((await readSettings($, scope)).inForce.continueAfterReset.value !== true) return
    const facts = await readDue($, scope, live)
    const starts = heldStarts(facts)
    const isAlone = liesStill(facts)
    if (starts.length === 0 && !isAlone && !(await wasStopped($))) return
    await $.prompt.submit({ text: weekStopTexts.begun(starts, isAlone ? dueTexts.alone : starts.length === 0 ? weekStopTexts.goOn : null) })
  })
}

/**
 * Whether the conversation had the message on the stop this week. One that said that the reset lies too
 * far ahead to go on by itself, which the key of `findMessage` calls `far`, does not count.
 */
async function wasStopped($: EngineInterface): Promise<boolean> {
  const { value: told = [] } = await $.state.get(toldDue)
  return told.some((key) => /^week .*stopped at /.test(key))
}
