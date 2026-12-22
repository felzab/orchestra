// The project's own steps of a landing, run in the agent's tree.
import type { EngineInterface } from 'claude-code'
import type { Landing } from '../core/landing.ts'
import type { Phase } from '../core/types.ts'
import { notYetTexts } from '../text/not-yet.ts'

interface StepsRun {
  readonly steps: readonly { readonly command: string; readonly exitCode: number }[]
  /**
   * Each path that a commit of the steps on this branch changed, from the repository's root. The commits of an earlier
   * call of `land` count, which `landCommits` of the agent's record names beside its merges: there the steps ran and the
   * landing ended behind them, so that this time they may have nothing left to change.
   */
  readonly paths: readonly string[]
}

/**
 * Runs each step whose patterns match a path of the landing, and commits what the steps changed to the agent's branch. That
 * commit is added to `landCommits` of the agent's record before it answers, as the merge's in the tree is.
 */
export function runSteps($: EngineInterface, landing: Landing): Promise<Phase<StepsRun>>
export function runSteps(): Promise<Phase<StepsRun>> {
  return Promise.resolve({ kind: 'stops', text: notYetTexts.step })
}
