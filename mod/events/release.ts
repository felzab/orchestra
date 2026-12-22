// The end of a tree as Claude Code sees it: whether it takes the tree away once the agent in it has ended.
import type { EngineInterface, VcsReleaseInput, VcsReleaseResult } from 'claude-code'
import type { GoingOn } from '../core/types.ts'

/** What becomes of a tree whose agent has ended, as Claude Code decides it. */
export function answerRelease(
  $: EngineInterface,
  e: VcsReleaseInput,
  run: GoingOn<VcsReleaseInput, VcsReleaseResult>,
): Promise<VcsReleaseResult> {
  return run.goOn(e)
}
