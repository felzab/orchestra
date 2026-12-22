// The section of `status` on the branches of ended sessions.
import type { EngineInterface } from 'claude-code'
import type { Work } from '../core/records.ts'
import type { Gathered, Section } from '../core/types.ts'

/** Each branch of a session that stays, and why. */
export function branchSection($: EngineInterface, works: Promise<Gathered<Work>>): Section
export function branchSection(): Section {
  return { name: 'branch', lines: () => Promise.resolve([]) }
}
