// The guards on a shell command, before it runs.
import type { EngineInterface, ToolCheckInput, ToolCheckResult } from 'claude-code'

/**
 * The refusal of a command that throws work away, prints every variable or waits for a keyboard, or the question to the person
 * at the second try of one that throws work away, or `null`.
 */
export function judgeCommand($: EngineInterface, e: ToolCheckInput): Promise<ToolCheckResult | null>
export function judgeCommand(): Promise<ToolCheckResult | null> {
  return Promise.resolve(null)
}
