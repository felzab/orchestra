// What the session's measurements say of the week's usage.
import type { EngineInterface } from 'claude-code'
import type { Scope } from '../core/types.ts'
import { logLine } from '../io/log.ts'
import type { Week } from '../io/usage.ts'

/** The whole point last seen. A reload or a new process loses it, and the log then holds one true figure twice. */
let last: number | null = null

/** Run where a window of the account's has moved. Each whole point of the week is one line of the log. */
export async function noteUsage($: EngineInterface, week: Week, scope: Scope): Promise<void> {
  if (week.kind !== 'read') return
  const point = Math.floor(week.percent)
  if (last === point) return
  last = point
  await logLine($, scope, 'usage', { percent: week.percent, resetsAt: week.resetsAt })
}
