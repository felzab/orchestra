// What the program does by itself while the person is away. None of the four is built yet, so nobody counts as away.
import type { EngineInterface, ToolCallInput } from 'claude-code'
import type { Scope } from '../core/types.ts'
import type { Live } from '../io/holder.ts'
import type { Run } from '../ops/do.ts'

/** The refusal of a dialog, or `null` where it opens. `isOwn` says that orchestra itself would open it. */
export function holdAsk(
  _$: EngineInterface,
  _scope: Scope,
  _e: ToolCallInput,
  _isOwn: boolean,
): Promise<string | null> {
  return Promise.resolve(null)
}

/** Ends being away, and gives the line that tells the model what waits for the person, or `null` where they were here. */
export function endAway(_$: EngineInterface, _scope: Scope): Promise<string | null> {
  return Promise.resolve(null)
}

/** The refusal of a permission prompt that would wait for nobody, or `null` where it opens. */
export function holdPrompt(
  _$: EngineInterface,
  _e: { readonly tool_name: string; readonly tool_input: unknown; readonly agent_id?: string },
  _run: Run,
): Promise<string | null> {
  return Promise.resolve(null)
}

/** Notifies a person who is away, once in an absence, that no agent runs and nothing is left to do without them. */
export function tellNothingRuns(_$: EngineInterface, _scope: Scope, _live: Live): Promise<void> {
  return Promise.resolve()
}
