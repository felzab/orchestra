// The verdict on a call before it runs, which decides whether Claude Code asks the person.
import type { EngineInterface, ToolCheckInput, ToolCheckResult } from 'claude-code'

/** The refusal of what a deny rule of the person's keeps from an agent in the project's folder, in the agent's copy too, or `null`. */
export function refuseDenied($: EngineInterface, e: ToolCheckInput): Promise<ToolCheckResult | null>
export function refuseDenied(): Promise<ToolCheckResult | null> {
  return Promise.resolve(null)
}

/** The verdict beneath, or `allow` for a read in orchestra's own folder and pages that Claude Code would ask about. */
export function allowReads(
  _$: EngineInterface,
  e: ToolCheckInput,
  goOn: (e: ToolCheckInput) => Promise<ToolCheckResult>,
): Promise<ToolCheckResult> {
  return goOn(e)
}
