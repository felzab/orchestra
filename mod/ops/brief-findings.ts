// The findings a fixer mends, as a part of its order.
import type { EngineInterface } from 'claude-code'
import type { BriefPart } from '../core/types.ts'

export function findingsPart(_$: EngineInterface): BriefPart {
  return { name: 'findings', applies: () => false, text: () => Promise.resolve('') }
}
