// The message on the stop at the person's share of the week: whether it is due, and that it was told.
import type { EngineInterface } from 'claude-code'
import { heldStarts } from '../core/due.ts'
import type { Call, Scope } from '../core/types.ts'
import { onToLimit, type StopMessage, weekStopTexts } from '../text/week-stop.ts'
import type { ToldWeek } from '../../types/index.d.ts'
import { findLiveSession, type Live } from './at-hand.ts'
import { readDue } from './due.ts'
import { orFault } from './fault.ts'
import { tellModel } from './tell-model.ts'
import { noteTold, readTold } from './told.ts'
import { untilReset, type WeekStand } from './week-held.ts'

/**
 * The message on the stop where it is due as a session starts, or `null`. It counts as told, so the end of that turn does
 * not say it again.
 */
export async function takeStopMessage($: EngineInterface, scope: Scope, stand: WeekStand): Promise<StopMessage | null> {
  const live = await findLiveSession($, scope)
  if (live === null || !stand.isHeld || stand.share < stand.stop) return null
  const { week: told } = await readTold($)
  const isNear = (await untilReset($, stand.resetsAt)) !== null
  const found = await findMessage($, scope, live, { stand, isNear, told })
  if (found !== null) await noteTold($, { week: found.told })
  return found?.message ?? null
}

interface Facing {
  readonly stand: WeekStand
  /** Whether the reset lies at most 24 hours ahead. */
  readonly isNear: boolean
  /** The messages the conversation had. */
  readonly told: readonly ToldWeek[]
  /** Whether the conversation is at work itself, so that something is left whoever runs and whatever waits. */
  readonly isTurnRunning?: boolean
}

/** What the person is to hear now of the week, with the messages that count as told once they have, or `null`. */
export async function findMessage(
  $: EngineInterface,
  scope: Scope,
  live: Live,
  { stand, isNear, told, isTurnRunning = false }: Facing,
): Promise<{ readonly told: readonly ToldWeek[]; readonly message: StopMessage } | null> {
  if (!stand.isHeld || live.session.stoppedAt !== null) return null
  const isReached = stand.share >= stand.stop
  const { stop, resetsAt } = stand
  // Of what was said of the reset the last counts, so that it is put right each time it no longer holds.
  const isFar = stand.continueAfterReset && resetsAt !== null && !isNear
  // That the work waits names no reset, since the week that held it is over by then.
  const due: ToldWeek = isReached ? { resetsAt, stop, said: isFar ? 'far' : 'stopped' } : { resetsAt: null, stop, said: 'waits' }
  const isOfStop = (one: ToldWeek): boolean => one.said !== 'waits' && one.stop === stop
  const isTold = told.some((one) => one.said === due.said && one.stop === stop && one.resetsAt === due.resetsAt)
  if (isTold || (!isReached && told.some(isOfStop))) return null
  if (!isTurnRunning) {
    const { running, session, entries } = await readDue($, scope, live)
    if (running.length > 0 || heldStarts({ session, entries }).length === 0) return null
  }
  const message = isReached ? weekStopTexts.stopped(stand, isNear) : { words: weekStopTexts.waits, onWords: [] }
  return { told: [...told.filter((one) => !isOfStop(one)), due], message }
}

/**
 * An answer that offers the person to run to the limit, with what Claude does once they say so. In front of a person who
 * typed the command the answer stands alone, and Claude reads the rest in the conversation.
 */
export async function offer($: EngineInterface, call: Call, answer: string): Promise<string> {
  if (call.caller !== 'person') return `${answer} ${onToLimit}`
  await orFault($, { event: 'command.run', signal: call.signal, scope: call }, null, () => tellModel($, onToLimit))
  return answer
}

/** Whether the conversation had the message on the stop, and not that the reset lies too far ahead to go on by itself. */
export async function wasStopped($: EngineInterface): Promise<boolean> {
  return (await readTold($)).week.some(({ said }) => said === 'stopped')
}
