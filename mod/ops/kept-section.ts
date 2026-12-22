// The section of `status` on what orchestra made and does not remove by itself.
import type { EngineInterface } from 'claude-code'
import type { Work } from '../core/records.ts'
import type { Gathered, Section } from '../core/types.ts'

/** Each thing that is no longer what was recorded of it, which waits for the person. */
export function keptSection($: EngineInterface, works: Promise<Gathered<Work>>): Section
export function keptSection(): Section {
  return { name: 'kept', lines: () => Promise.resolve([]) }
}
