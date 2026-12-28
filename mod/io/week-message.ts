// The message on the stop at the person's share of the week: whether it is due, and that it was told.
import type { EngineInterface } from 'claude-code'
import { heldStarts } from '../core/due.ts'
import type { Scope } from '../core/types.ts'
import { weekStopTexts } from '../text/week-stop.ts'
import { findLiveSession, type Live } from './at-hand.ts'
import { readDue } from './due.ts'
import { noteTold, readTold } from './told.ts'
import { untilReset, type WeekStand } from './week-held.ts'

/** What each key of `toldDue` on this week begins with. */
export const weekOf = ({ resetsAt }: WeekStand): string => `week ${resetsAt ?? ''} `

/**
 * The message on the stop where it is due as a session starts, or `null`. It counts as told, so the end of that turn does
 * not say it again.
 */
export async function takeStopMessage($: EngineInterface, scope: Scope, stand: WeekStand): Promise<string | null> {
  const live = await findLiveSession($, scope)
  if (live === null || !stand.isHeld || stand.share < stand.stop) return null
  const told = await readTold($)
  const isNear = (await untilReset($, stand.resetsAt)) !== null
  const found = await findMessage($, scope, live, { stand, isNear, told })
  if (found !== null) await noteTold($, found.told)
  return found?.message ?? null
}

interface Facing {
  readonly stand: WeekStand
  /** Whether the reset lies at most 24 hours ahead. */
  readonly isNear: boolean
  /** What `toldDue` holds. */
  readonly told: readonly string[]
  /** Whether the conversation is at work itself, so that something is left whoever runs and whatever waits. */
  readonly isTurnRunning?: boolean
}

/** What the person is to hear now of the week, with what `toldDue` holds once they have, or `null`. */
export async function findMessage(
  $: EngineInterface,
  scope: Scope,
  live: Live,
  { stand, isNear, told, isTurnRunning = false }: Facing,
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

/**
 * Whether the conversation had the message on the stop this week. One that said that the reset lies too
 * far ahead to go on by itself, which the key of `findMessage` calls `far`, does not count.
 */
export async function wasStopped($: EngineInterface): Promise<boolean> {
  const told = await readTold($)
  return told.some((key) => /^week .*stopped at /.test(key))
}
