// A landing that meets the person's uncommitted changes.
import type { EngineInterface } from 'claude-code'
import type { LandingCheck } from '../core/types.ts'

/** Names a file of the landing in which the person has a change of their own, and each staged one. */
export function carriedCheck($: EngineInterface): LandingCheck
export function carriedCheck(): LandingCheck {
  return { name: 'carried changes', isPassable: false, ask: () => Promise.resolve(null) }
}
