// The answers from a page that stand as a block in the person's message.
import type { EngineInterface, PromptSubmitInput } from 'claude-code'
import { findBlock } from '../core/block.ts'
import { look } from '../io/holder.ts'
import type { Run } from '../ops/do.ts'
import { recordAnswers } from '../ops/answers.ts'
import { answersTexts } from '../text/answers.ts'
import { takeoverStrings } from '../text/takeover.ts'
import { makeScope } from './session.ts'

/**
 * Records the block a message of the person's holds and gives the text that goes on in its place, with the person's own
 * words behind it, or `null` where it holds none. Behind a page's comment Claude Code orders the model to change the page
 * and to answer there, so the text stands in the place of the whole message.
 */
export async function takeBlock($: EngineInterface, e: PromptSubmitInput, run: Run): Promise<string | null> {
  const block = findBlock(e.text)
  if (block === null) return null
  const { page, round, words } = block
  const inPlace = (said: readonly string[]): string =>
    [answersTexts.opening(page, round), ...said, ...(words === '' ? [] : [words])].join('\n\n')

  // A conversation that never held a work is told so without a look at the disk.
  const { value: heldWork = null } = await $.state.get({ plugin: 'orchestra', key: 'heldWork' })
  if (heldWork === null) return inPlace([answersTexts.noWork])
  const scope = await makeScope($, run)
  run.know(scope)
  const standing = await look($, scope)
  if (standing.kind === 'replaced') {
    if (standing.by === null) return inPlace([answersTexts.noWork])
    return inPlace([answersTexts.unrecorded(takeoverStrings.goesOn(standing.by.title)), answersTexts.ending])
  }
  const { text } = await recordAnswers($, scope, block)
  return inPlace([text, answersTexts.ending])
}
