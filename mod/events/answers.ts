// The answers from a page that stand as a block in the person's message.
import type { EngineInterface, PromptSubmitInput } from 'claude-code'
import { findBlock } from '../core/block.ts'
import type { Scope } from '../core/types.ts'
import { look } from '../io/holder.ts'
import { maskWords } from '../io/words.ts'
import { ran } from '../io/work.ts'
import type { Run } from '../ops/do.ts'
import { recordAnswers } from '../ops/answers.ts'
import { answersTexts } from '../text/answers.ts'
import { secretStrings } from '../text/secrets.ts'
import { makeScope } from './session.ts'

/**
 * Records the block a message of the person's holds and gives the text that goes on in its place, with the person's own
 * words behind it, or `null` where it holds none. Behind a page's comment Claude Code orders the model to change the page
 * and to answer there, so the text stands in the place of the whole message, also where the recording breaks. `attempt` is
 * `askPart` for this step.
 */
export async function takeBlock(
  $: EngineInterface,
  e: PromptSubmitInput,
  run: Run,
  attempt: (part: () => Promise<string>) => Promise<string | null>,
): Promise<string | null> {
  const block = findBlock(e.text)
  if (block === null) return null
  const { page, round, words } = block
  const inPlace = (said: readonly (string | null)[]): string =>
    ran([answersTexts.opening(page, round), ...said, words]).text
  /** Where not all was recorded, the answers stand behind the text, since the message itself is seen by nobody any more. */
  const withBlock = async (scope: Scope | null, said: readonly string[]): Promise<string> => {
    const { text, isMasked, fault } = await maskWords($, scope, block.text)
    return inPlace([...said, isMasked ? secretStrings.notKept : null, fault, answersTexts.asSent(text)])
  }

  // A conversation that never held a work is told so without a look at the disk.
  const { value: heldWork = null } = await $.state.get({ plugin: 'orchestra', key: 'heldWork' })
  if (heldWork === null) return withBlock(null, [answersTexts.noWork])
  const known: { scope: Scope | null } = { scope: null }
  const taken = await attempt(async () => {
    const scope = await makeScope($, run)
    known.scope = scope
    run.know(scope)
    const standing = await look($, scope)
    if (standing.kind === 'replaced') {
      const { by } = standing
      return withBlock(scope, [by === null ? answersTexts.noWork : answersTexts.takenOver(by.title)])
    }
    const { kind, text, isOver } = await recordAnswers($, scope, block)
    const said = [text, isOver === true ? answersTexts.endingOver : answersTexts.ending]
    return kind === 'ran' ? inPlace(said) : withBlock(scope, said)
  })
  return taken ?? withBlock(known.scope, [answersTexts.broke, answersTexts.ending])
}
