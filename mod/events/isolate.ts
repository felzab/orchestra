// The making of a tree, before the agent that works in it takes its first turn.
import type { EngineInterface, VcsIsolateInput, VcsIsolateResult } from 'claude-code'
import type { GoingOn } from '../core/types.ts'

/**
 * The tree Claude Code makes, noted in the log and set up for the agent, or one of orchestra's own where Claude Code can
 * make none, which `makeTree` or `remakeTree` gives back noted and set up already. Where that gives a refusal, the answer
 * is a `deny` with it, after the reason of `goOn` where that refused. It may take minutes: a handler of 200 seconds was
 * let run to its end. A message to an agent that has ended raises this event again within one process only where its tree
 * was orchestra's own and is gone.
 */
export function answerIsolate(
  $: EngineInterface,
  e: VcsIsolateInput,
  run: GoingOn<VcsIsolateInput, VcsIsolateResult>,
): Promise<VcsIsolateResult> {
  return run.goOn(e)
}
