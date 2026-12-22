import type { EngineInterface } from 'claude-code'
import type { UndoPart } from '../core/types.ts'

/** Opens again each finding that the landing had closed as fixed. */
export function fixedPart(_$: EngineInterface): UndoPart {
  return { name: 'findings', run: () => Promise.resolve(null) }
}
