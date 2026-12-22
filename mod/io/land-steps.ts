// The project's own steps of a landing, run in the agent's tree.
import type { EngineInterface } from 'claude-code'
import type { Landing } from '../core/landing.ts'
import type { Phase } from '../core/types.ts'
import { notYetTexts } from '../text/not-yet.ts'

interface StepsRun {
  readonly steps: readonly { readonly command: string; readonly exitCode: number }[]
  /** Each path the steps changed and their commit holds, from the repository's root. */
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
