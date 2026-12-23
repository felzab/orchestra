// What the reader of a plan for savings is told, as a part of its order.
import type { EngineInterface } from 'claude-code'
import type { BriefPart } from '../core/types.ts'

export function savingsPart(_$: EngineInterface): BriefPart {
  return { name: 'savings', applies: () => false, text: () => Promise.resolve('') }
}
