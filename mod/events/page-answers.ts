// The answers from a page as they reach the conversation: in the person's message, or as a notice of a comment on the page.
import type { EngineInterface, PromptSubmitInput, TurnCompleteInput } from 'claude-code'
import { type Block, findBlock } from '../core/block.ts'
import { readNotice } from '../core/comment-frame.ts'
import { orFault } from '../io/fault.ts'
import { readFirstComment, ruleOn } from '../io/publish.ts'
import { keepWords } from '../io/said.ts'
import { maskWords } from '../io/words.ts'
import { findNews, findSentAt, takeAnswers } from '../ops/answers.ts'
import { answersTexts } from '../text/pages.ts'
import { isTheirs } from './answers.ts'
import { turnNow } from './turn.ts'

/**
 * Records them, and gives the text that goes on to Claude in the prompt's place, or `null` for any other prompt. The notice of a
 * press whose answers came before it goes on to nobody, and the person reads what stands in `drop`. Behind
 * a comment Claude Code orders the model to change the page and to answer there, so the text takes the place of all of it, also
 * where the recording breaks. What the person wrote around a paste stands behind it.
 */
export async function takePageAnswers(
  $: EngineInterface,
  e: PromptSubmitInput,
): Promise<{ readonly text: string } | { readonly drop: string } | null> {
  const block = await findSent($, e)
  if (block === null) return null
  const { isDone, text } = (await orFault($, { event: 'prompt.submit' }, () => takeAnswers($, block))) ?? {
    isDone: false,
    text: answersTexts.broke,
  }
  if (e.origin.kind === 'task-notification' && text === answersTexts.again(block.page, block.round)) return { drop: answersTexts.late }
  const isBelow = !isDone && block.lines.length > 0
  if (block.words !== '') await orFault($, { event: 'prompt.submit' }, () => keepWords($, [{ by: 'prompt', question: null, words: block.words }]))
  const parts = [text, isBelow ? answersTexts.asSent((await maskWords($, block.text)).text) : '', block.words]
  return { text: parts.filter((one) => one !== '').join('\n\n') }
}

/** The block that a prompt brings, or `null`. Of nobody but the person it is their answers. */
async function findSent($: EngineInterface, { text, origin }: PromptSubmitInput): Promise<Block | null> {
  if (isTheirs(origin)) return findBlock(text)
  const notice = origin.kind === 'task-notification' ? readNotice(text) : null
  if (notice === null || (await ruleOn($, 'read_comments')) !== 'none') return null
  const block = findBlock((await readFirstComment($, notice.link, notice.thread)) ?? '')
  // The notice names no author, so the answers themselves are read where the person alone can write.
  return block === null ? null : { ...block, lines: [], words: '' }
}

const pause = 30_000
let lookAgainAt = 0

/**
 * What a page brought while Claude works, for the end of a tool call of the main conversation, or `null`. Claude Code holds the
 * notice of a press until the turn is over, which can take hours. It looks at most every 30 seconds.
 */
export async function bringAnswers($: EngineInterface): Promise<string | null> {
  const now = await $.clock.now()
  if (now < lookAgainAt) return null
  lookAgainAt = now + pause
  return findNews($)
}

/** The calls of the main conversation that would end with its turn: all but a shell command that has begun. */
let bound = 0
export async function countBound<T>(call: () => Promise<T>): Promise<T> {
  bound += 1
  try {
    return await call()
  } finally {
    bound -= 1
  }
}

const beat = 5000
/** The press for which a turn was stopped last. One that cannot be taken in stops no second one. */
let stoppedFor = 0
/** The turn behind which Claude is to go on, where nothing else begins the next one, and what it is told then. */
let followed = { turn: '', text: '' }
/** Has Claude go on by itself once this turn has ended, as with work that does not wait for the answers of a page. */
export const goOnBehindThis = (text: string): void => void (followed = { turn: turnNow(), text })

/**
 * Runs a shell command that `countBound` counts, which can take long, and looks at the page meanwhile. Once something was
 * sent, it stops the turn: Claude Code then moves the command to the background, where it goes on and brings its result by
 * itself, and the notice of the press, which waited for the turn's end, begins the next one at once.
 */
export async function runBesidePage<T>($: EngineInterface, command: () => Promise<T>): Promise<T> {
  let isOver = false
  let isLooking = false
  const look = async (): Promise<void> => {
    const sentAt = await findSentAt($)
    if (sentAt === undefined) timer.cancel()
    // A copy of the program that was loaded within this turn does not know which one it is.
    if (!sentAt || sentAt === stoppedFor || isOver || bound > 0 || turnNow() === '') return
    timer.cancel()
    stoppedFor = sentAt
    // The notice of the press begins the next turn, and where it stays away this does.
    goOnBehindThis(answersTexts.fetch)
    await $.turn.abort({ turnId: followed.turn })
  }
  const timer = $.clock.every(beat, () => {
    if (isLooking) return
    isLooking = true
    void orFault($, { event: 'tool.run' }, look).then(() => (isLooking = false))
  })
  bound -= 1
  try {
    return await command()
  } finally {
    bound += 1
    isOver = true
    timer.cancel()
  }
}

/** Run at the end of each turn. */
export function goOnBehind($: EngineInterface, { turnId }: TurnCompleteInput): void {
  const { turn, text } = followed
  if (turnId !== turn) return
  $.clock.after(beat, () => {
    if (turnNow() === turnId) void orFault($, { event: 'turn.complete' }, () => $.prompt.submit({ text }))
  })
}
