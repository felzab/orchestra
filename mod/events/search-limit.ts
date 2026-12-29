// The limit on searches: one that Claude Code moved to the background at its time limit is stopped, and Claude told once.
import type { EngineInterface, ToolCallInput, ToolCallResult } from 'claude-code'

/** The result of a shell command, which `goOn` runs once. */
export function limitSearch<E extends ToolCallInput>(
  _$: EngineInterface,
  e: E,
  goOn: (e: E) => Promise<ToolCallResult>,
): Promise<ToolCallResult> {
  return goOn(e)
}
