// What the program does by itself while the person is away.
import type { EngineInterface, ToolCallInput, TurnCompleteInput } from 'claude-code'

/** The refusal of a dialog, whose questions are kept as open ones, or `null` where it opens. */
export function refuseDialog($: EngineInterface, e: ToolCallInput): Promise<string | null>
export function refuseDialog(): Promise<string | null> {
  return Promise.resolve(null)
}

/** The refusal of a permission prompt that would wait for nobody, or `null` where it opens. */
export function refusePermission(
  $: EngineInterface,
  e: { readonly tool_name: string; readonly tool_input: unknown; readonly agent_id?: string },
): Promise<string | null>
export function refusePermission(): Promise<string | null> {
  return Promise.resolve(null)
}

/** What Claude reads beside a prompt of the person's, that they still count as away, or `null`. */
export function remindAway($: EngineInterface): Promise<string | null>
export function remindAway(): Promise<string | null> {
  return Promise.resolve(null)
}

/** Run at the end of each turn: tells the person once on their phone that nothing runs any more. */
export function tellNothingRuns($: EngineInterface, e: TurnCompleteInput): Promise<void>
export function tellNothingRuns(): Promise<void> {
  return Promise.resolve()
}
