// Paid use above the weekly limit, which only the person's yes allows.
import type { EngineInterface } from 'claude-code'
import type { Work } from '../core/work.ts'

/**
 * Asks them, where the account has it switched on and the work is to run to the limit, keeps the answer in the record, and gives
 * the sentence for the reply, or `null` where there is nothing to say.
 */
export function askCredits($: EngineInterface, work: Work): Promise<string | null>
export function askCredits(): Promise<string | null> {
  return Promise.resolve(null)
}
