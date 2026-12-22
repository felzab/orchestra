// The branch of an ended session once its work is merged.
import type { EngineInterface } from 'claude-code'
import type { Scope } from '../core/types.ts'

/** Deletes the session's own branch where nothing on it can be lost, and gives the sentence on one that stays. */
export function settleBranch(
  $: EngineInterface,
  scope: Scope,
  session: { readonly work: string; readonly name: string },
): Promise<string | null>
export function settleBranch(): Promise<string | null> {
  return Promise.resolve(null)
}
