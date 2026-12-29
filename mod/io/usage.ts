// How much of the weekly limit is used, as Claude Code itself says it in the session.
import type { EngineInterface } from 'claude-code'

export type Week =
  /** `percent` is 0 to 100, with at most one decimal, as the last reply brought it. */
  | { readonly kind: 'read'; readonly percent: number; readonly resetsAt: string | null }
  /** There is no figure yet, before the first reply. It says nothing of the account. */
  | { readonly kind: 'notReadYet' }
  /** The account has no weekly limit, as with an API key, or the week has just begun anew. */
  | { readonly kind: 'noWeeklyWindow' }

/** It costs nothing and asks nobody else, so it is called wherever the figure is needed and kept nowhere. */
export function readWeek($: EngineInterface): Promise<Week>
export function readWeek(): Promise<Week> {
  return Promise.resolve({ kind: 'notReadYet' })
}
