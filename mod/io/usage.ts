// How much of the weekly limit is used, as Claude Code itself says it in the session, and how that stands to the person's stop.
import type { EngineInterface } from 'claude-code'
import type { WeekHold } from '../core/week-stop.ts'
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

/**
 * How the week holds new agents back, or `null` where it does not: below the person's stop, before the first reply, and on an
 * account without a weekly window. Claude Code drops the window at the reset, so a new week holds nothing. Beyond the limit
 * itself nothing goes on but by their yes to paid use.
 */
export async function readHold($: EngineInterface, work: Work): Promise<WeekHold | null> {
  const week = await readWeek($)
  if (week.kind !== 'read') return null
  const { usageStopPercent: stop } = (await readSettings($, work.folder, work)).values
  if (week.percent < stop || (stop === 100 && work.mayUseCredits === true)) return null
  return { share: week.percent, stop, resetsAt: week.resetsAt }
}
