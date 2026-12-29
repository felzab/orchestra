// The answers from a page as they reach the conversation: in the person's message, or as a notice of a comment on the page.
import type { EngineInterface, PromptSubmitInput } from 'claude-code'
import type { Said } from '../../types/index.d.ts'
import { type Block, findBlock } from '../core/block.ts'
import { readNotice } from '../core/comment-frame.ts'
import { answersFile } from '../core/work.ts'
import { orFault } from '../io/fault.ts'
import { readFirstComment, ruleOn } from '../io/publish.ts'
import { readTime } from '../io/scope.ts'
import { addLines, findOwnWork, workFolder } from '../io/store.ts'
import { maskWords } from '../io/words.ts'
import { handOverAnswers, takeAnswers } from '../ops/answers.ts'
import { answersTexts } from '../text/pages.ts'

/**
 * Records them, and gives the text that goes on to Claude in the prompt's place, or `null` for any other prompt. Behind a
 * comment Claude Code orders the model to change the page and to answer there, so the text takes the place of all of it, also
 * where the recording breaks. What the person wrote around a paste stands behind it.
 */
export async function takePageAnswers($: EngineInterface, e: PromptSubmitInput): Promise<string | null> {
  const block = await findSent($, e)
  if (block === null) return null
  const { isDone, text } = (await orFault($, { event: 'prompt.submit' }, () => takeAnswers($, block))) ?? {
    isDone: false,
    text: answersTexts.broke,
  }
  const isBelow = !isDone && block.lines.length > 0
  if (block.words !== '') await orFault($, { event: 'prompt.submit' }, () => keepWords($, block.words))
  return [text, isBelow ? answersTexts.asSent((await maskWords($, block.text)).text) : '', block.words]
    .filter((one) => one !== '')
    .join('\n\n')
}

/** The block that a prompt brings, or `null`. Of nobody but the person it is their answers. */
async function findSent($: EngineInterface, { text, origin }: PromptSubmitInput): Promise<Block | null> {
  if (['composer', 'bridge', 'sdk'].includes(origin.kind)) return findBlock(text)
  const notice = origin.kind === 'task-notification' ? readNotice(text) : null
  if (notice === null || (await ruleOn($, 'read_comments')) !== 'none') return null
  const block = findBlock((await readFirstComment($, notice.link, notice.thread)) ?? '')
  // The notice names no author, so the answers themselves are read where the person alone can write.
  return block === null ? null : { ...block, lines: [], words: '' }
}

const pause = 30_000
let lookAgainAt = 0

/** Run at each tool call of the main conversation, beside it: looks at most every 30 seconds whether a page was sent. */
export async function lookForAnswers($: EngineInterface): Promise<void> {
  const now = await $.clock.now()
  if (now < lookAgainAt) return
  lookAgainAt = now + pause
  await handOverAnswers($)
}

async function keepWords($: EngineInterface, words: string): Promise<void> {
  const work = await findOwnWork($)
  if (work === null) return
  const line: Said = { at: await readTime($), by: 'prompt', key: null, question: null, words: (await maskWords($, words)).text }
  await addLines($, answersFile(await workFolder($, work.name)), [line])
}
