// The time limit on a search.
import type { EngineInterface, ToolCallInput, ToolCallResult } from 'claude-code'
import type { Scope } from '../core/types.ts'

/** The call of a search with the limit as its own `timeout`, or `null` for a call that is left as it is. */
export function limitSearch<E extends ToolCallInput>($: EngineInterface, scope: Scope, e: E): Promise<E | null>
export function limitSearch(): Promise<null> {
  return Promise.resolve(null)
}

/** What a call that `limitSearch` changed came to, its search ended where the limit was reached. */
export function endSearch(
  $: EngineInterface,
  scope: Scope,
  e: ToolCallInput,
  result: ToolCallResult,
): Promise<ToolCallResult>
export function endSearch(
  _$: EngineInterface,
  _scope: Scope,
  _e: ToolCallInput,
  result: ToolCallResult,
): Promise<ToolCallResult> {
  return Promise.resolve(result)
}
