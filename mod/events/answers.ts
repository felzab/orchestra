// Writes down what the person types and answers, from a typed start to the end of the work.
import type { EngineInterface, PromptSubmitInput, ToolCallInput, ToolCallResult } from 'claude-code'
import { refuseDialog } from './away.ts'

/** Run at each prompt: the person's own goes into `answers.jsonl`, or without an open work into `saidBefore`. */
export function noteWords($: EngineInterface, e: PromptSubmitInput): Promise<void>
export function noteWords(): Promise<void> {
  return Promise.resolve()
}

/**
 * The result of a dialog, which `goOn` opens once, after each question with its answer was written down. While the person is away
 * none opens. `opener` is the plugin that opened it: orchestra's own dialogs come through here too, and are no question of Claude's.
 */
export function takeDialog<E extends ToolCallInput>(
  $: EngineInterface,
  e: E,
  goOn: (e: E) => Promise<ToolCallResult>,
  opener: string,
): Promise<ToolCallResult>
export async function takeDialog<E extends ToolCallInput>(
  $: EngineInterface,
  e: E,
  goOn: (e: E) => Promise<ToolCallResult>,
): Promise<ToolCallResult> {
  const deny = await refuseDialog($, e)
  return deny === null ? goOn(e) : { deny }
}
