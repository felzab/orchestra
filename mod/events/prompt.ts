// A prompt as it is sent, before Claude reads it.
import type { EngineInterface, PromptSubmitInput } from 'claude-code'
import { findBlock } from '../core/block.ts'
import { orFault } from '../io/fault.ts'
import { noteWords } from './answers.ts'
import { remindAway } from './away.ts'
import { takePageAnswers } from './page-answers.ts'
import { beginTurn } from './session.ts'

/**
 * The prompt that goes on. Claude Code takes one hook for all prompts, so each step stands by itself here: where one breaks, the
 * others are still made. The turn is begun here too, since its first request does not wait for `turn.start`, and what Claude must
 * know before it changes a file would come with the second. The person's words are written down as they came, and what a page
 * sends is no word they typed.
 */
export async function takePrompt($: EngineInterface, e: PromptSubmitInput): Promise<PromptSubmitInput | { readonly drop: string }> {
  const place = { event: 'prompt.submit' }
  await orFault($, place, () => beginTurn($))
  if (findBlock(e.text) === null) await orFault($, place, () => noteWords($, e))
  const answers = await orFault($, place, () => takePageAnswers($, e))
  if (answers !== null && 'drop' in answers) return answers
  const isFromPerson = e.origin.kind === 'composer' || e.origin.kind === 'bridge'
  if (isFromPerson) await orFault($, place, () => noteUnheard($))
  const reminder = isFromPerson ? await orFault($, place, () => remindAway($)) : null
  return { ...e, text: answers?.text ?? e.text, ...(reminder === null ? {} : { context: [...(e.context ?? []), reminder] }) }
}

/** `classic.UserPromptSubmit` comes behind this one, and takes it back where it comes at all. */
async function noteUnheard($: EngineInterface): Promise<void> {
  const hearsClassic = { plugin: 'orchestra', key: 'hearsClassic' } as const
  if ((await $.state.get(hearsClassic)).value === undefined) await $.state.set(hearsClassic, false)
}
