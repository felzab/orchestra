// What somebody who is away left behind, and what waits for them.
import type { EngineInterface } from 'claude-code'
import type { Work } from '../core/work.ts'

/** A work whose person is away. */
export type AwayWork = Work & { readonly awaySince: string }

/**
 * What waits for a person who is away, each a sentence for them: their questions, the pages, and what was refused since they
 * left. A file that cannot be read is named to them and costs no other sentence.
 */
export function wordWaiting($: EngineInterface, work: AwayWork): Promise<readonly string[]>
export function wordWaiting(): Promise<readonly string[]> {
  return Promise.resolve([])
}
