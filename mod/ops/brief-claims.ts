// The refusal of an order whose paths another writer holds.
import type { EngineInterface } from 'claude-code'
import type { BriefRefusal } from '../core/types.ts'

export function claimRefusal($: EngineInterface): BriefRefusal
export function claimRefusal(): BriefRefusal {
  return { name: 'claims', isPassable: true, ask: () => Promise.resolve(null) }
}
