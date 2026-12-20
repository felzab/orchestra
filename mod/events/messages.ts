// The messages between the coordinator and its agents, which go by Claude Code's own `SendMessage`.
import type { EngineInterface, ToolCallInput, ToolCallResult } from 'claude-code'
import type { GoingOn } from '../core/types.ts'

/** The answer to a `SendMessage` call. It goes on by `goOn`, or refuses the message or holds it back. */
export function answerMessage<E extends ToolCallInput>(
  $: EngineInterface,
  e: E,
  run: GoingOn<E, ToolCallResult>,
): Promise<ToolCallResult> {
  return run.goOn(e)
}
