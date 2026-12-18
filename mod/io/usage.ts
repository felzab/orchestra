// How much of the week the account has used and what the session has cost, as Claude Code itself says it in the session.
import type { EngineInterface, SessionUsage } from 'claude-code'

export type Week =
  | {
      readonly kind: 'read'
      /** 0 to 100, with at most one decimal. While the session is idle it is the last reply's. */
      readonly percent: number
      readonly resetsAt: string | null
    }
  /** The session has had no reply yet. It says nothing of the account. */
  | { readonly kind: 'notReadYet' }
  /** The account has no weekly limit, as with an API key. */
  | { readonly kind: 'noWeeklyWindow' }

export interface UsageReading {
  readonly week: Week
  /** An estimate in US dollars and no bill, or `null` where Claude Code keeps none. */
  readonly costUsd: number | null
}

/** Costs nothing and asks nobody else, so it is called wherever the figure is needed and kept nowhere. */
export async function readUsage($: EngineInterface): Promise<UsageReading> {
  const usage = await $.session.usage()
  return { week: weekOf(usage), costUsd: usage.cost?.usd ?? null }
}

/** Reads the figures of `$.session.usage()` or of `session.measure`, which are the same. */
export function weekOf({ rateLimits, promptCache }: Pick<SessionUsage, 'rateLimits' | 'promptCache'>): Week {
  const week = rateLimits.find(({ kind }) => kind === 'seven_day')
  if (week !== undefined) return { kind: 'read', percent: week.percentUsed, resetsAt: week.resetsAt ?? null }
  // Without a limit the list stays empty after the first reply too. That reply is what brings `promptCache`.
  const hasReply = rateLimits.length > 0 || promptCache !== undefined
  return { kind: hasReply ? 'noWeeklyWindow' : 'notReadYet' }
}
