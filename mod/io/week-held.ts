// Whether the week holds new work back, and what waits for it. Whoever has to know asks here alone.
import type { EngineInterface } from 'claude-code'
import { heldStarts } from '../core/due.ts'
import type { Scope } from '../core/types.ts'
import { isHeld } from '../core/week-stop.ts'
import { findLiveSession } from './at-hand.ts'
import { readSettings } from './config.ts'
import { readOpen } from './ledger.ts'
import { readUsage } from './usage.ts'

/** How the week stands towards the person's stop. */
export interface WeekStand {
  readonly share: number
  readonly stop: number
  /** `null` where Claude Code gives none. */
  readonly resetsAt: string | null
  readonly continueAfterReset: boolean
  readonly isHeld: boolean
}

/** How far ahead a reset may lie for the session to go on by itself, in milliseconds. */
const longest = 24 * 60 * 60_000

const waitsForPerson = { plugin: 'orchestra', key: 'waitsForPerson' } as const

/**
 * How the week stands now, or `null` where no share of it is known: before the first reply, and on an account without a
 * weekly window. Claude Code drops the window at the reset, so where the week held new agents before, none means that it
 * has begun anew.
 */
export async function readStand($: EngineInterface, scope: Scope): Promise<WeekStand | null> {
  const [week, { value: waits = null }] = await Promise.all([readUsage($), $.state.get(waitsForPerson)])
  if (week.kind !== 'read' && waits === null) return null
  const { percent: share, resetsAt } = week.kind === 'read' ? week : { percent: 0, resetsAt: null }
  const { inForce } = await readSettings($, scope)
  const stop = Number(inForce.usageStopPercent.value)
  const continueAfterReset = inForce.continueAfterReset.value === true
  const live = share < stop ? null : await findLiveSession($, scope)
  const mayUseCredits = live?.session.mayUseCredits === true
  return { share, stop, resetsAt, continueAfterReset, isHeld: isHeld({ share, stop, mayUseCredits, continueAfterReset, waitsForPerson: waits }) }
}

/**
 * Keeps, at or above the stop, whether the week held new agents: they then wait for the person once it has begun anew. A
 * session that goes on above the stop waits for nobody.
 */
export async function noteStand($: EngineInterface, stand: WeekStand): Promise<void> {
  if (stand.share >= stand.stop) await $.state.set(waitsForPerson, stand.isHeld ? stand.share : null)
}

/**
 * Whether new agents are held now. An entry of the ledger with the trigger `reset` is due exactly where this gives
 * `false`.
 */
export async function isWeekHeld($: EngineInterface, scope: Scope): Promise<boolean> {
  return (await readStand($, scope))?.isHeld === true
}

/** Whether the week holds and the start of an agent waits for its end. */
export async function holdsWorkBack($: EngineInterface, scope: Scope): Promise<boolean> {
  if (!(await isWeekHeld($, scope))) return false
  const live = await findLiveSession($, scope)
  return live !== null && heldStarts({ session: live.session, entries: (await readOpen($, scope, live.work)).items }).length > 0
}

/** Milliseconds from now to the reset, where it lies at most 24 hours ahead, or else `null`. */
export async function untilReset($: EngineInterface, resetsAt: string | null): Promise<number | null> {
  const wait = Date.parse(resetsAt ?? '') - (await $.clock.now())
  return wait >= 0 && wait <= longest ? wait : null
}

/** Whether the work goes on at the reset without a message: as the person set it, and where the timer can wait for it. */
export async function goesOnByItself($: EngineInterface, { continueAfterReset, resetsAt }: WeekStand): Promise<boolean> {
  return continueAfterReset && (await untilReset($, resetsAt)) !== null
}
