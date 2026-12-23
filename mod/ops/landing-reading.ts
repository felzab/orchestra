// What a landing asks of the reading of its work.
import type { EngineInterface } from 'claude-code'
import type { LandingCheck } from '../core/types.ts'

export function unreadCheck(_$: EngineInterface): LandingCheck {
  return { name: 'not read', isPassable: true, ask: () => Promise.resolve(null) }
}

export function openFindingCheck(_$: EngineInterface): LandingCheck {
  return { name: 'important finding open', isPassable: true, ask: () => Promise.resolve(null) }
}
