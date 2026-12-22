// The week's share at a session's start and end, as the log holds it.
import type { EngineInterface } from 'claude-code'
import type { Scope } from '../core/types.ts'

/** Writes the line `usage` of a session's start or end. Nothing writes it yet. */
export function noteWeek(_$: EngineInterface, _scope: Scope, _when: 'start' | 'end'): Promise<void> {
  return Promise.resolve()
}
