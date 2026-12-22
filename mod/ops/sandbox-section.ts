// The section of `status` on Claude Code's sandbox.
import type { EngineInterface } from 'claude-code'
import type { Section } from '../core/types.ts'

/** Says, while the sandbox is on, that orchestra's own commands run outside it. */
export function sandboxSection($: EngineInterface): Section
export function sandboxSection(): Section {
  return { name: 'sandbox', lines: () => Promise.resolve([]) }
}
