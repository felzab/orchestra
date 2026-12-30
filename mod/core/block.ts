// The block of answers a page gives back: how it is found in a message, what its lines say, and what of it does not fit what
// the page asked. tests/blocks.ts holds one with every form of a line.
import { blockTexts } from '../text/pages.ts'
import { readComment, readNotice } from './comment-frame.ts'
import type { PageItem } from './page-input.ts'

/** An item as the record of its page keeps it. */
export type AskedItem = PageItem & { readonly number: number }

/** One line on an item, or on a run of items that were left as recommended. */
interface BlockLine {
  readonly from: number
  readonly to: number
  /** A letter, `none`, `fits`, `change`, or `text` for a new wording. Missing for a note alone, and for a run. */
  readonly pick?: string
  readonly wording?: string
  readonly note?: string
  /** The person's own words behind a run, where a short paste was typed on without a new line. */
  readonly behind?: string
}

export interface Block {
  readonly page: string
  readonly round: number
  /** `null` stands for a line in none of the forms. Without any, the answers themselves lie in the page's database. */
  readonly lines: readonly (BlockLine | null)[]
  /** What the person wrote around it, as they wrote it, or an empty text. */
  readonly words: string
  /** The block itself as it came, without the frame. */
  readonly text: string
}

/** What a block says of one item: both `null` where it was left as recommended, and `answer` alone for a note by itself. */
export interface Given {
  /** The option's name, `fits`, `change`, `none of these` or the new wording. */
  readonly answer: string | null
  readonly note: string | null
}

const opening = /^orchestra answers ([a-z0-9]{4}) round ([1-9]\d*)$/

/** Claude Code puts a paste of four lines or more into this frame, and a long one: docs/platform.md, D29. */
const paste = /^<pasted_content id="([^"\n]*)">\n(.*?)\n<\/pasted_content id="\1">$/gms

/**
 * The block in a message: in the first paste that is one, or in the message itself. `null` where there is none. It is asked
 * of every prompt, so it looks at the text alone.
 */
export function findBlock(message: string): Block | null {
  const text = message.replace(/\r\n?/g, '\n')
  const pastes = [...text.matchAll(paste)]
  for (const { 0: whole, 2: content = '', index } of pastes) {
    const block = readBlock(content)
    if (block === null) continue
    const around = [text.slice(0, index), block.words, text.slice(index + whole.length)]
    const words = around.map((part) => part.trim()).filter((part) => part !== '')
    return { ...block, words: words.join('\n\n') }
  }
  return readBlock(text) ?? (pastes.length === 0 ? findBelow(text) : null)
}

/** A block's first line behind words on the same line, as where they were typed before a paste too short for a frame. */
const behindWords = /^(.*\s)(orchestra answers [a-z0-9]{4} round [1-9]\d*)$/

/**
 * The block below words of the person's, or behind them on its first line. It has to be whole, with nothing behind it, so
 * that a message that only quotes one goes on as it came.
 */
function findBelow(text: string): Block | null {
  const lines = text.split('\n')
  const alone = lines.findIndex((line) => opening.test(line.trim()))
  const first = alone < 0 ? lines.findIndex((line) => behindWords.test(line.trim())) : alone
  const line = lines[first]?.trim() ?? ''
  const [, before = '', start = line] = behindWords.exec(line) ?? []
  const block = readBlock([start, ...lines.slice(first + 1)].join('\n'))
  if (block === null || block.words !== '' || block.lines.length === 0 || block.lines.includes(null)) return null
  return { ...block, words: [...lines.slice(0, first), before].join('\n').trim() }
}

/** Whether a prompt holds the answers of a page of orchestra's, so that it is no word of the person's own. */
export const holdsAnswers = (text: string): boolean => findBlock(text) !== null || readNotice(text) !== null

/**
 * Reads a bare block, or the first line of one in a page's comment. What stands behind the last line with a form is the
 * person's words. Whatever else a comment holds may be from somebody the page was shared with, and is passed over.
 */
function readBlock(text: string): Block | null {
  const comment = readComment(text)
  const [first = '', ...below] = (comment ?? text).trim().split('\n')
  const [, page, round] = opening.exec(first.trim()) ?? []
  if (page === undefined || round === undefined) return null
  if (comment !== null) return { page, round: Number(round), lines: [], words: '', text: first }
  const read = below.map((line) => ({ line, said: readLine(line.trim()) }))
  const last = read.findLastIndex(({ said }) => said !== null)
  const behind = read[last]?.said?.behind ?? ''
  const own = read.slice(0, last + 1).filter(({ line }) => line.trim() !== '')
  return {
    page,
    round: Number(round),
    lines: own.map(({ said }, index) => (index < own.length - 1 && said?.behind !== undefined ? null : said)),
    words: [behind, ...below.slice(last + 1)].join('\n').trim(),
    text: [first, ...own.map(({ line }) => line)].join('\n').trimEnd().slice(0, behind === '' ? undefined : -behind.length).trim(),
  }
}

function readLine(line: string): BlockLine | null {
  const run = /^(\d+)(?: to (\d+))? as recommended(?:\s+(.+))?$/s.exec(line)
  if (run !== null) {
    const items = { from: Number(run[1]), to: Number(run[2] ?? run[1]) }
    return run[3] === undefined ? items : { ...items, behind: run[3] }
  }
  // A letter an item cannot have is read too, so that it is named, also where it stands last.
  const [, item, pick, note = ''] = /^(\d+) ([A-Z]{1,2}|none|fits|change)(?::(.*))?$/s.exec(line) ?? []
  if (item !== undefined && pick !== undefined) {
    const own = { from: Number(item), to: Number(item), pick }
    return note.trim() === '' ? own : { ...own, note: unescape(note.trim()) }
  }
  const [, number, field, words = ''] = /^(\d+) (text|note): (.+)$/s.exec(line) ?? []
  if (number === undefined) return null
  const own = { from: Number(number), to: Number(number) }
  return field === 'text' ? { ...own, pick: field, wording: unescape(words) } : { ...own, note: unescape(words) }
}

const unescape = (words: string): string =>
  words.replace(/\\([\\n])/g, (_, sign: string) => (sign === 'n' ? '\n' : sign))

/** What the block says of each item it names, by the item's number, and each fault of it as a sentence. */
export function judgeBlock(
  { round, lines }: Block,
  items: readonly AskedItem[],
): { readonly given: ReadonlyMap<number, Given>; readonly faults: readonly string[] } {
  const given = new Map<number, Given>()
  /** The items with a new wording and no note yet, which a second line may bring. */
  const reworded = new Set<number>()
  const faults: string[] = []
  for (const [index, line] of lines.entries()) {
    if (line === null) {
      faults.push(blockTexts.formless(index + 1))
      continue
    }
    const { from, to, pick, note = null } = line
    const meant = items.filter(({ number }) => from <= number && number <= to)
    if (meant.length === 0 || meant.length !== to - from + 1) {
      faults.push(blockTexts.notAsked(from === to ? String(from) : `${String(from)} to ${String(to)}`, round))
      continue
    }
    for (const item of meant) {
      const { number } = item
      const earlier = given.get(number)
      const answers = answersOf(item)
      if (pick !== undefined && !answers.includes(pick)) faults.push(blockTexts.notAnAnswer(number, pick, answers))
      if (pick === undefined && note === null && item.recommended === undefined) {
        faults.push(blockTexts.notRecommended(number))
      }
      const isItsNote = pick === undefined && note !== null && reworded.delete(number)
      if (earlier !== undefined && !isItsNote) faults.push(blockTexts.twice(number))
      const answer = pick === undefined ? (earlier?.answer ?? null) : (line.wording ?? wordsFor(item, pick))
      given.set(number, { answer, note })
      if (pick === 'text') reworded.add(number)
    }
  }
  return { given, faults: [...new Set(faults)] }
}

const letterAt = (index: number): string => String.fromCharCode(65 + index)

const answersOf = ({ kind, options = [] }: PageItem): readonly string[] =>
  kind === 'choose' ? [...options.map((_, index) => letterAt(index)), 'none'] : ['fits', 'change', 'text']

/** An answer in the words of the record, by its short form in a block or in `recommended`. */
function wordsFor({ options = [] }: PageItem, pick: string): string {
  if (pick === 'none') return 'none of these'
  return options.find((_, index) => letterAt(index) === pick)?.name ?? pick
}

export interface Decision {
  /** In the words of the page, or of the person where they wrote another wording. */
  readonly answer: string
  /** Whether the person chose it, or left it as recommended. */
  readonly isMarked: boolean
}

/** What is recommended for an item, in the words of the page, or `null`. */
export const recommendedFor = (item: PageItem): string | null =>
  item.recommended === undefined ? null : wordsFor(item, item.recommended)

/** What an item is answered with, or `null` where it stays open: a recommendation is no answer once the person asks back. */
export function decisionOn(item: PageItem, given: Given | undefined): Decision | null {
  if (given === undefined) return null
  if (given.answer !== null) return { answer: given.answer, isMarked: true }
  const recommended = recommendedFor(item)
  return given.note !== null || recommended === null ? null : { answer: recommended, isMarked: false }
}
