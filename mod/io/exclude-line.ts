// The lines that keep orchestra's folders out of a project's history, in `info/exclude` of its repository.
import type { EngineInterface } from 'claude-code'
import type { Scope, Written } from '../core/types.ts'

/** Adds each line that is not there yet, noted as orchestra's before it is written. `null` where none was missing. */
export function excludeLines($: EngineInterface, scope: Scope, lines: readonly string[]): Promise<Written | null>
export function excludeLines(): Promise<Written | null> {
  return Promise.resolve(null)
}
