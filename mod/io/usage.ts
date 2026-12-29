// How much of the weekly limit is used, as Claude Code itself says it in the session, and how that stands to the person's stop.
import type { EngineInterface } from 'claude-code'
import { isHeld } from '../core/week-stop.ts'
import type { Work } from '../core/work.ts'
import { readSettings } from './settings.ts'

export type Week =
  /** `percent` is 0 to 100, with at most one decimal, as the last reply brought it. */
  | { readonly kind: 'read'; readonly percent: number; readonly resetsAt: string | null }
  /** There is no figure yet, before the first reply. It says nothing of the account. */
  | { readonly kind: 'notReadYet' }
  /**
   * A reply has come and there is no weekly window, as with an API key. An account that has one reads so too from the week's
   * reset to the next reply, since Claude Code drops a window at its reset: https://code.claude.com/docs/en/statusline
   */
  | { readonly kind: 'noWeeklyWindow' }

/** It costs nothing and asks nobody else, so it is called wherever the figure is needed and kept nowhere. */
export async function readWeek($: EngineInterface): Promise<Week> {
  const { rateLimits, promptCache } = await $.session.usage()
  const week = rateLimits.find(({ kind }) => kind === 'seven_day')
  if (week !== undefined) return { kind: 'read', percent: week.percentUsed, resetsAt: week.resetsAt ?? null }
  // Without a limit the list stays empty after the first reply too. That reply is what brings `promptCache`.
  const hasReply = rateLimits.length > 0 || promptCache !== undefined
  return { kind: hasReply ? 'noWeeklyWindow' : 'notReadYet' }
}

/** How the week stands to the stop of a work. */
export interface WeekStand {
  readonly share: number
  readonly stop: number
  /** `null` where Claude Code gives none. */
  readonly resetsAt: string | null
  readonly isHeld: boolean
  readonly continueAfterReset: boolean
  /** Milliseconds to the reset, or `null` where it lies further ahead than the program waits for it. */
  readonly untilReset: number | null
}

/** How far ahead a reset may lie for the work to go on by itself, in milliseconds. */
const longest = 24 * 60 * 60_000

const waitsForPerson = { plugin: 'orchestra', key: 'waitsForPerson' } as const

/**
 * How the week stands now, or `null` where no share of it is known: before the first reply, and on an account without a
 * weekly window. Claude Code drops the window at the reset, so where the week held new agents before, none means that it has
 * begun anew.
 *
 * At or above the stop it is kept whether the week holds: the work then waits for the person once the week has begun anew.
 */
export async function readStand($: EngineInterface, work: Work): Promise<WeekStand | null> {
  const [week, { value: waits = null }] = await Promise.all([readWeek($), $.state.get(waitsForPerson)])
  if (week.kind !== 'read' && waits === null) return null
  const { percent: share, resetsAt } = week.kind === 'read' ? week : { percent: 0, resetsAt: null }
  const { usageStopPercent: stop, continueAfterReset } = (await readSettings($, work.folder, work)).values
  const holds = isHeld({ share, stop, continueAfterReset, mayUseCredits: work.mayUseCredits === true, waitsForPerson: waits })
  if (share >= stop) await $.state.set(waitsForPerson, holds ? share : null)
  const wait = Date.parse(resetsAt ?? '') - (await $.clock.now())
  return { share, stop, resetsAt, isHeld: holds, continueAfterReset, untilReset: wait >= 0 && wait <= longest ? wait : null }
}

/** The person's word, by which the work goes on in a new week. */
export async function liftHold($: EngineInterface): Promise<void> {
  await $.state.set(waitsForPerson, null)
}
