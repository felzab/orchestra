// The verdict on a tool call before it runs, which decides whether Claude Code asks.
import type { EngineInterface, ToolCheckInput, ToolCheckResult } from 'claude-code'
import type { GoingOn } from '../core/types.ts'

/** The verdict. It takes the one beneath from `goOn`, which it may answer differently. */
export function answerCheck(
  $: EngineInterface,
  e: ToolCheckInput,
  run: GoingOn<ToolCheckInput, ToolCheckResult>,
): Promise<ToolCheckResult> {
  return run.goOn(e)
}
