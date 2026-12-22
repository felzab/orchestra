// What the person answered before a work was open.
import type { EngineInterface } from 'claude-code'
import type { Scope } from '../core/types.ts'

/**
 * Writes the answers `$.state` keeps as rulings of the work this conversation holds, and gives the sentences for the
 * answer of `open`. Nothing is kept yet.
 */
export function writeKept(_$: EngineInterface, _scope: Scope): Promise<readonly string[]> {
  return Promise.resolve([])
}
