// The branch of a session.
import type { EngineInterface } from 'claude-code'
import type { Phase, Scope } from '../core/types.ts'

/**
 * The branch a session is cut from: `given` is what `open` was given, or `null` for the project's own. It is `null` where
 * none can be named, and where no branch is cut: in a linked worktree that stands on a branch, and in a folder orchestra
 * set up. `settleChanges` is told it before the cut, and `cutBranch` asks it itself.
 */
export function baseOf($: EngineInterface, scope: Scope, given: string | null): Promise<string | null>
export function baseOf(): Promise<string | null> {
  return Promise.resolve(null)
}

/**
 * Makes the branch of the session of this name and checks it out. It writes `branch`, `base` and `isBranchOurs` into the
 * session's record itself, before the switch, and empties them again where git refuses it: the record alone holds them.
 * `isBranchOurs` is false for the branch a linked worktree stood on already and for the one branch of a folder orchestra
 * set up, neither of which is ever deleted. `base` is what `open` was given, `null` for the project's own.
 */
export function cutBranch($: EngineInterface, scope: Scope, session: string, base: string | null): Promise<Phase>
export function cutBranch(): Promise<Phase> {
  return Promise.resolve({ kind: 'goes', said: [] })
}
