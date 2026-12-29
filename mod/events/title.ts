// The title of a conversation, which bears the name of the work it holds.
import type { EngineInterface } from 'claude-code'

/** The title that this prompt sets, or `null` where the one that stands stays. That the event came at all is noted in `hearsClassic`. */
export function titleOf(
  $: EngineInterface,
  e: { readonly session_title?: string; readonly agent_id?: string },
): Promise<string | null>
export function titleOf(): Promise<string | null> {
  return Promise.resolve(null)
}
