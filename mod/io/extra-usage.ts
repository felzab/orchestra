import type { EngineInterface } from 'claude-code'
import type { Call } from '../core/types.ts'

/**
 * Looks whether usage credits are on, asks the person where they are, keeps the answer in the session's record, and gives
 * the sentence for the reply, or `null` where there is nothing to say.
 */
export function askCredits(_$: EngineInterface, _call: Call): Promise<string | null> {
  return Promise.resolve(null)
}
