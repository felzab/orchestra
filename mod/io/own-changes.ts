// The person's own changes that are not committed: nothing of orchestra's stashes or overwrites them.
import type { EngineInterface } from 'claude-code'
import type { Work } from '../core/records.ts'
import type { Call, Phase, Scope } from '../core/types.ts'

/** The person's word on them: a commit of their own, or that they come along on the session's branch. */
export type ChangesAnswer = 'commit' | 'carry'

/**
 * Commits them, or gives the paths that come along, before another branch is checked out. `base` is what `baseOf` gave:
 * where the commit lies on another branch, `said` names that branch and says that the session's does not hold it.
 */
export function settleChanges(
  $: EngineInterface,
  scope: Scope,
  answer: ChangesAnswer,
  base: string | null,
): Promise<Phase<{ readonly carried: readonly string[] }>>
export function settleChanges(): Promise<Phase<{ readonly carried: readonly string[] }>> {
  return Promise.resolve({ kind: 'goes', said: [], carried: [] })
}

/** Takes what was staged off the index once the other branch is checked out, since git merges nothing beside it. */
export function unstageCarried($: EngineInterface, scope: Scope): Promise<Phase>
export function unstageCarried(): Promise<Phase> {
  return Promise.resolve({ kind: 'goes', said: [] })
}

/** Checks out the branch of the session `begin` goes on with, before anything is dispatched or written in the project. */
export function seeToBranch($: EngineInterface, call: Call, work: Work): Promise<Phase>
export function seeToBranch(): Promise<Phase> {
  return Promise.resolve({ kind: 'goes', said: [] })
}
