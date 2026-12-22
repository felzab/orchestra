// The answers from a page that stand as a block in the person's message.
import type { EngineInterface, PromptSubmitInput } from 'claude-code'
import type { Run } from '../ops/do.ts'

/**
 * Records the block a message holds and gives the text that goes on in its place, or `null` where it holds none. Not
 * built yet: it gives `null`.
 */
export function takeBlock(_$: EngineInterface, _e: PromptSubmitInput, _run: Run): Promise<string | null> {
  return Promise.resolve(null)
}
