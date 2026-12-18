// What the session's measurements say of the week's usage.
import type { EngineInterface, SessionMeasureInput } from 'claude-code'
import type { Scope } from '../core/types.ts'
import { logLine } from '../io/log.ts'
import { weekOf } from '../io/usage.ts'

/** The whole point last written. A reload of the mod loses it, and the log then holds the same true figure twice. */
let last: { readonly conversation: string; readonly point: number } | null = null

/** Run where a window of the account's has moved. Each whole point of the week is one line of the log. */
export async function noteUsage($: EngineInterface, e: SessionMeasureInput, scope: Scope): Promise<void> {
  const week = weekOf(e)
  if (week.kind !== 'read') return
  const { conversation } = scope.place
  const point = Math.floor(week.percent)
  if (last?.conversation === conversation && last.point === point) return
  const written = await logLine($, scope, 'usage', { percent: week.percent, resetsAt: week.resetsAt })
  // A line for a held file waits in the store and is not handed over twice.
  if (written?.kind === 'written' || written?.kind === 'held') last = { conversation, point }
}
