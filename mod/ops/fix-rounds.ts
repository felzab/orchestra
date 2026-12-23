// The last round of fixes, after which only the person grants another.
import type { EngineInterface } from 'claude-code'
import type { BriefRefusal, DispatchHold } from '../core/types.ts'

export function fixRefusal(_$: EngineInterface): BriefRefusal {
  return { name: 'fix rounds', isPassable: false, ask: () => Promise.resolve(null) }
}

/** The same, for the message that would start a writer on another fix. */
export function roundsHold(_$: EngineInterface): DispatchHold {
  return { name: 'fix rounds', ask: () => Promise.resolve(null) }
}
