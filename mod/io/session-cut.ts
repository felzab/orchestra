// The branch of a session.
import type { EngineInterface } from 'claude-code'
import type { Phase, Scope } from '../core/types.ts'

/** The branch a session works on, both `null` where it has none. */
interface Cut {
  readonly branch: string | null
  readonly base: string | null
  /**
   * Whether orchestra made the branch, as the record's `isBranchOurs` holds it. False for the one a linked worktree
   * stood on already and for the one branch of a folder orchestra set up: neither is ever deleted.
   */
  readonly isOurs: boolean
}

/**
 * The branch a session is cut from: `given` is what `open` was given, or `null` for the project's own. It is `null` where
 * no branch can be named. `settleChanges` is told it before the cut, and `cutBranch` asks it itself.
 */
export function baseOf($: EngineInterface, scope: Scope, given: string | null): Promise<string | null>
export function baseOf(): Promise<string | null> {
  return Promise.resolve(null)
}

/**
 * Makes the branch of the session of this name and checks it out. It writes `branch`, `base` and `isBranchOurs` into the
 * session's record itself, before the switch, and empties them again where git refuses it. `base` is what `open` was
 * given, `null` for the project's own.
 */
export function cutBranch($: EngineInterface, scope: Scope, session: string, base: string | null): Promise<Phase<Cut>>
export function cutBranch(): Promise<Phase<Cut>> {
  return Promise.resolve({ kind: 'goes', said: [], branch: null, base: null, isOurs: false })
}
