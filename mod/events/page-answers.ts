// The answers from a page as they reach the conversation: in the person's message, or as a notice of a comment on the page.
import type { EngineInterface, PromptSubmitInput } from 'claude-code'

/** Records them, and gives the text that goes on to Claude in the prompt's place, or `null` for any other prompt. */
export function takePageAnswers($: EngineInterface, e: PromptSubmitInput): Promise<string | null>
export function takePageAnswers(): Promise<string | null> {
  return Promise.resolve(null)
}
