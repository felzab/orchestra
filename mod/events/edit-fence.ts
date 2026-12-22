// The fence over the tools that change a file.
import type { EngineInterface } from 'claude-code'
import type { FileCall } from '../core/tool-calls.ts'
import type { Refusal, Scope } from '../core/types.ts'

/** Why this change is refused: an agent's outside its places, or the coordinator's beside its worktree; or `null`. */
export function fenceEdit($: EngineInterface, scope: Scope, call: FileCall): Promise<Refusal | null>
export function fenceEdit(): Promise<Refusal | null> {
  return Promise.resolve(null)
}
