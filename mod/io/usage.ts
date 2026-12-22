// How much of the week's allowance is used, as Claude Code itself says it in the session.
import type { EngineInterface, SessionUsage } from 'claude-code'

export type Week =
  | {
      readonly kind: 'read'
      /** 0 to 100, with at most one decimal, as the last reply brought it. */
      readonly percent: number
      readonly resetsAt: string | null
    }
  /** There is no figure yet, before the first reply. It says nothing of the account. */
  | { readonly kind: 'notReadYet' }
  /**
   * A reply has come and there is no weekly window, as with an API key. An account that has one reads so too from the
   * week's reset to the next reply, since Claude Code drops a window at its reset:
   * https://code.claude.com/docs/en/statusline
   */
  | { readonly kind: 'noWeeklyWindow' }

/** Costs nothing and asks nobody else, so it is called wherever the figure is needed and kept nowhere. */
export async function readUsage($: EngineInterface): Promise<Week> {
  return readWeek(await $.session.usage())
}

/** Reads the figures of `$.session.usage()` or of `session.measure`, which are the same. */
export function readWeek({ rateLimits, promptCache }: Pick<SessionUsage, 'rateLimits' | 'promptCache'>): Week {
  const week = rateLimits.find(({ kind }) => kind === 'seven_day')
  if (week !== undefined) return { kind: 'read', percent: week.percentUsed, resetsAt: week.resetsAt ?? null }
  // Without a limit the list stays empty after the first reply too. That reply is what brings `promptCache`.
  const hasReply = rateLimits.length > 0 || promptCache !== undefined
  return { kind: hasReply ? 'noWeeklyWindow' : 'notReadYet' }
}
