// How much of the week's allowance is used, as Claude Code itself says it in the session.
import type { EngineInterface, SessionUsage } from 'claude-code'

export type Week =
  | {
      readonly kind: 'read'
      /** 0 to 100, with at most one decimal, as the last reply brought it. */
      readonly percent: number
      readonly resetsAt: string | null
    }
  /** There is no figure now, before the first reply or after the week's reset. It says nothing of the account. */
  | { readonly kind: 'notReadYet' }
  /** Replies have come and none brought a weekly window, as with an API key. */
  | { readonly kind: 'noWeeklyWindow' }

/** Costs nothing and asks nobody else, so it is called wherever the figure is needed and kept nowhere. */
export async function readUsage($: EngineInterface): Promise<Week> {
  return readWeek($, await $.session.usage())
}

/** Reads the figures of `$.session.usage()` or of `session.measure`, which are the same. */
export async function readWeek(
  $: EngineInterface,
  { rateLimits, promptCache }: Pick<SessionUsage, 'rateLimits' | 'promptCache'>,
): Promise<Week> {
  const week = rateLimits.find(({ kind }) => kind === 'seven_day')
  // Claude Code drops a window at its reset, until the next reply: https://code.claude.com/docs/en/statusline
  const wasSeen = (await $.state.get({ plugin: 'orchestra', key: 'weekSeen' })).value === true
  if (week !== undefined && !wasSeen) await $.state.set({ plugin: 'orchestra', key: 'weekSeen' }, true)
  if (week !== undefined) return { kind: 'read', percent: week.percentUsed, resetsAt: week.resetsAt ?? null }
  // Without a limit the list stays empty after the first reply too. That reply is what brings `promptCache`.
  const hasReply = rateLimits.length > 0 || promptCache !== undefined
  return { kind: hasReply && !wasSeen ? 'noWeeklyWindow' : 'notReadYet' }
}
