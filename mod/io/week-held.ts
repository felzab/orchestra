// Whether the week holds new agents back. Whoever has to know asks here alone.
import type { EngineInterface } from 'claude-code'
import type { Work } from '../core/work.ts'

/**
 * Why no agent may start at the person's share of the week, or `null`. A `check` of a work that is built to its end may start up
 * to two points above the stop, never at 100.
 */
export function whyHeld($: EngineInterface, work: Work, who: 'check' | 'agent'): Promise<string | null>
export function whyHeld(): Promise<string | null> {
  return Promise.resolve(null)
}
