// A landing that changes a path the person keeps from Claude.
import type { EngineInterface } from 'claude-code'
import type { LandingCheck } from '../core/types.ts'

/** Names a path of the landing that the person's rules deny to `Edit`. */
export function deniedCheck($: EngineInterface): LandingCheck
export function deniedCheck(): LandingCheck {
  return { name: 'denied paths', isPassable: false, ask: () => Promise.resolve(null) }
}
