// The section of `status` on what changed outside the places of the agents.
import type { EngineInterface } from 'claude-code'
import type { Work } from '../core/records.ts'
import type { Gathered, Section } from '../core/types.ts'

/** Each change that was named at the end of an agent. */
export function changedSection($: EngineInterface, works: Promise<Gathered<Work>>): Section
export function changedSection(): Section {
  return { name: 'changed', lines: () => Promise.resolve([]) }
}
