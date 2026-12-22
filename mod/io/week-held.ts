// Whether the week holds new work back. Whoever has to know asks here alone.
import type { EngineInterface } from 'claude-code'
import type { Scope } from '../core/types.ts'

/**
 * Whether new agents are held now. An entry of the ledger with the trigger `reset` is due exactly where this gives
 * `false`. Not built yet: nothing is held.
 */
export function isWeekHeld(_$: EngineInterface, _scope: Scope): Promise<boolean> {
  return Promise.resolve(false)
}

/**
 * Whether the week holds and something waits for its end: an entry with the trigger `reset`, or an item that is ready.
 * Not built yet: nothing waits.
 */
export function holdsWorkBack(_$: EngineInterface, _scope: Scope): Promise<boolean> {
  return Promise.resolve(false)
}
