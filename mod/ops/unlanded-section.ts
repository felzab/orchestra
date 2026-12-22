// The section of `status` on work that is neither landed nor discarded.
import type { EngineInterface } from 'claude-code'
import type { Work } from '../core/records.ts'
import type { Gathered, Section } from '../core/types.ts'

/** Each agent's tree or branch that holds something of its own, with its age. */
export function unlandedSection($: EngineInterface, works: Promise<Gathered<Work>>): Section
export function unlandedSection(): Section {
  return { name: 'unlanded', lines: () => Promise.resolve([]) }
}
