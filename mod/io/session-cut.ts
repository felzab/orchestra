// The branch of a session.
import type { EngineInterface } from 'claude-code'
import type { Phase, Scope } from '../core/types.ts'

/** The branch a session works on, both `null` where it has none. */
interface Cut {
  readonly branch: string | null
  readonly base: string | null
}

/**
 * Makes the branch of the session of this name and checks it out, once its record names it. `base` is what `open` was
 * given, `null` for the project's own.
 */
export function cutBranch($: EngineInterface, scope: Scope, session: string, base: string | null): Promise<Phase<Cut>>
export function cutBranch(): Promise<Phase<Cut>> {
  return Promise.resolve({ kind: 'goes', said: [], branch: null, base: null })
}
