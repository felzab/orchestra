// The title of the conversation.
import type { EngineInterface } from 'claude-code'
import type { Run } from '../ops/do.ts'

/** The title this prompt sets, or `null` where the one that stands stays. Not built yet: it gives `null`. */
export function titleOf(
  _$: EngineInterface,
  _e: { readonly session_title?: string },
  _run: Run,
): Promise<string | null> {
  return Promise.resolve(null)
}
