// A prompt as it is sent, before Claude reads it.
import type { EngineInterface, PromptSubmitInput } from 'claude-code'
import { holdsAnswers } from '../core/block.ts'
import { orFault } from '../io/fault.ts'
import { liftHold } from '../io/usage.ts'
import { noteWords } from './answers.ts'
import { remindAway } from './away.ts'
import { takePageAnswers } from './page-answers.ts'

/**
 * The prompt that goes on. Claude Code takes one hook for all prompts, so each step stands by itself here: where one breaks, the
 * others are still made. The person's words are written down first, as they came. What a page sends is no word they typed.
 */
export async function takePrompt($: EngineInterface, e: PromptSubmitInput): Promise<PromptSubmitInput> {
  const place = { event: 'prompt.submit' }
  if (!holdsAnswers(e.text)) await orFault($, place, () => noteWords($, e))
  const text = await orFault($, place, () => takePageAnswers($, e))
  const isFromPerson = e.origin.kind === 'composer' || e.origin.kind === 'bridge'
  if (isFromPerson) await orFault($, place, () => liftHold($))
  const reminder = isFromPerson ? await orFault($, place, () => remindAway($)) : null
  return { ...e, text: text ?? e.text, ...(reminder === null ? {} : { context: [...(e.context ?? []), reminder] }) }
}
