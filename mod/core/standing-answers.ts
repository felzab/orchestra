// What becomes of each item a page's block answers, against what was said of it before: in an earlier block of the same
// round, in a later round, in the dialog or in the chat. From plain facts, so nothing is read or written here.
import { answersTexts } from '../text/answers.ts'
import { type AskedItem, type Given, wordsFor } from './block.ts'
import { addNote, isSameQuestion, matchQuestion } from './questions.ts'
import { type LedgerEntry, type LedgerLine, openEntries, type Ruling } from './records.ts'
import { standingRulings } from './sources.ts'
import type { JsonObject } from './types.ts'

/** Each entry that was closed, with when and how, and the number of the ruling that its closing line names, or `null`. */
export function endedEntries(lines: readonly LedgerLine[]) {
  const ends = new Map(lines.flatMap((line) => (line.event === 'close' ? [[line.id, line] as const] : [])))
  return openEntries(lines.filter(({ event }) => event !== 'close')).flatMap((entry) => {
    const end = ends.get(entry.id)
    if (end === undefined) return []
    const [, by] = /\bruling ([1-9]\d*)\b/i.exec(end.evidence) ?? []
    return [{ entry, at: end.at, how: end.how, by: by === undefined ? null : Number(by) }]
  })
}

/** Each ruling that the person took back, with each number it was known by, and the number of the one that took it back. */
export const takenBack = (rulings: readonly Ruling[]) =>
  rulings.flatMap(({ number, withdraws }, index) =>
    standingRulings(rulings.slice(0, index))
      .filter(({ numbers }) => numbers.some((one) => one === withdraws))
      .map((one) => ({ ...one, back: number })),
  )

/**
 * The number of the standing ruling that a new answer to this question ends though nobody names it, or `null`: a page's
 * recommendation that the person left as it was. `question` is without its secrets, as a ruling holds it.
 */
export const unmarkedFor = (question: string, rulings: readonly Ruling[]): number | null =>
  standingRulings(rulings).findLast(
    ({ ruling: { source, marked, question: asked } }) =>
      source === 'page' && marked === false && asked !== null && isSameQuestion(asked, question),
  )?.ruling.number ?? null

/**
 * Whether this text asks the question of a page's item, alone or among others. `page` is the page whose quotes count too, as
 * Claude writes them: behind the page's name, and behind a number there.
 */
export function quotesQuestion(text: string, question: string, page: string | null): boolean {
  const asked = question.trim()
  return asked !== '' && startsOf(text, page).some((start) => isWholeAt(text, asked, start))
}

const headOf = (text: string): RegExpExecArray | null => /^Page (\w+)\b[^:\n]*: /.exec(text)

/** Where a question can begin in a text: at its start, or behind the page's name or a number. */
function startsOf(text: string, page: string | null): readonly number[] {
  const [head = '', named] = (page === null ? null : headOf(text)) ?? []
  if (named !== page) return [0]
  return [head.length, ...[...text.matchAll(/\b\d+\. /g)].map(({ index, 0: number }) => index + number.length)]
}

/** Whether this question stands there with its last word, and is not the beginning of a longer one. */
const isWholeAt = (text: string, question: string, start: number): boolean =>
  text.startsWith(question, start) && (/[.?!]$/.test(question) ? /^(?:\s|$)/ : /^\s*(?:\n|$)/).test(text.slice(start + question.length))

interface Round {
  readonly round: number
  readonly at: string
  /** The number of the ruling of the chat that ended it, or `null`. */
  readonly ruling: number | null
  readonly items: readonly JsonObject[]
}

export const itemsOf = ({ items }: Round): readonly AskedItem[] => items as unknown as readonly AskedItem[]

/** What the work's files say of rulings and questions, read once for all items. */
interface Known {
  readonly rulings: readonly Ruling[]
  readonly counts: ReturnType<typeof standingRulings>
  readonly taken: ReturnType<typeof takenBack>
  readonly open: readonly LedgerEntry[]
  readonly ended: ReturnType<typeof endedEntries>
}

/** The items of a round that ask in the words of this one, itself among them, such as "Does it fit?" below several pictures. */
const alikeIn = (items: readonly AskedItem[], { question }: AskedItem): readonly AskedItem[] =>
  items.filter((one) => isSameQuestion(one.question, question))

/** What an item says of itself beside its question. */
const marksOf = ({ short, heading, line, exhibits = [] }: AskedItem): readonly string[] =>
  [short, heading, line, ...exhibits.map(({ text }) => text)].filter((one) => one !== undefined)

/** The one of these items that has the most in common with `other`, or `null` where several have as much. */
function closestTo(other: AskedItem, items: readonly AskedItem[]): AskedItem | null {
  const counts = items.map((one) => marksOf(one).filter((mark) => marksOf(other).includes(mark)).length)
  const most = Math.max(...counts)
  return counts.filter((count) => count === most).length === 1 ? (items[counts.indexOf(most)] ?? null) : null
}

/**
 * Whether a later round asks this item of its own round again: by its entry, or by its words, since an answer closes the
 * entry and a page takes no closed one. Where several items of its round have the same words and the later one asks fewer of
 * them, each of those is the one it is closest to. What nothing tells apart counts as asked no more, so that no answer is lost.
 */
function isAnew(item: AskedItem, own: readonly AskedItem[], later: readonly AskedItem[]): boolean {
  if (item.entry !== undefined && later.some(({ entry }) => entry === item.entry)) return true
  const [asked, again] = [alikeIn(own, item), alikeIn(later, item)]
  const ofEntry = (other: AskedItem): AskedItem | undefined =>
    asked.find(({ entry }) => entry !== undefined && entry === other.entry)
  return again.length >= asked.length || again.some((other) => (ofEntry(other) ?? closestTo(other, asked)) === item)
}

/** The words by which the ledger holds this item's question: its own, and the item's place where another one has the same. */
const wordsOf = (item: AskedItem, page: string, own: Round): string =>
  alikeIn(itemsOf(own), item).length === 1
    ? item.question
    : answersTexts.ofItem({ page, round: own.round, number: item.number, short: item.short ?? null }, item.question)

const recommendedOf = (item: AskedItem): string | null =>
  item.recommended === undefined ? null : wordsFor(item, item.recommended)

const optionsOf = ({ kind, options = [] }: AskedItem): readonly string[] =>
  kind === 'choose' ? options.map(({ name }) => name) : ['fits', 'change']

/** The open question of an item that was not answered, in the words of its entry, by which that is found. */
export const questionOf = (item: AskedItem, words: string, entry: LedgerEntry | null, note: string | null) => ({
  question: entry?.text ?? words,
  options: optionsOf(item),
  recommended: recommendedOf(item),
  note,
})

interface Standing {
  readonly page: string
  readonly round: number
  /** The latest later round that asks the question anew, or `null`. */
  readonly anew: number | null
  /** The last round built after this one, or `null`. */
  readonly last: number | null
  /**
   * Set where the question was closed or answered since, in the dialog or by the person's words in the chat, with the ruling
   * that did it, where one is named that still counts, and whether that one says more than the answer to this item.
   */
  readonly settled: { readonly by: Ruling | null; readonly saysMore: boolean } | null
  /** What the person said in the chat of this page and not of which item, where nothing newer answers this one, or `null`. */
  readonly unclear: Ruling | null
  /** What counts of an earlier block of the same round, or `null`. */
  readonly earlier: Ruling | null
  /** The last answer of a block to this item, taken back or not, and each with the same answer that it took the place of. */
  readonly chain: readonly Ruling[]
  /** Whether the person took back what they had said of it, and nothing they said since answers it. */
  readonly isTakenBack: boolean
}

/** The words of the question of an item in the ledger, its open entry, or `null`, and what was said of it before this block. */
export function standingOf(
  item: AskedItem,
  { page, own, later }: { readonly page: string; readonly own: Round; readonly later: readonly Round[] },
  { rulings, counts, taken, open, ended }: Known,
): { readonly words: string; readonly entry: LedgerEntry | null; readonly standing: Standing } {
  const { round } = own
  const words = wordsOf(item, page, own)
  // A note alone opens an entry that the item does not name.
  const entry = open.find(({ id }) => id === item.entry) ?? matchQuestion(open, words)
  const isMine = (one: Ruling): boolean => one.page === page && one.round === round && one.item === item.number
  const earlier = counts.findLast(({ ruling: one }) => isMine(one))?.ruling ?? null
  const sent = standingRulings(rulings.slice(0, rulings.findLastIndex(isMine) + 1)).at(-1)
  const since = ended.filter(({ at }) => Date.parse(at) >= Date.parse(own.at))
  const found = entry === null ? matchQuestion(since.map((one) => one.entry).reverse(), words) : null
  const end = ended.find((one) => one.entry.id === (found?.id ?? item.entry))
  const isLater =
    end !== undefined &&
    (earlier === null || (end.by === null ? Date.parse(end.at) > Date.parse(earlier.at) : end.by > earlier.number))
  const by = counts.find(({ numbers }) => numbers.some((one) => one === end?.by))?.ruling ?? null
  // An answer in the chat to a question that stands in no entry closes none.
  const isInChat = (one: Ruling): boolean => one.source !== 'page' && Date.parse(one.at) >= Date.parse(own.at)
  const inChat = counts.map(({ ruling: one }) => one).filter(isInChat)
  const heldIn = (text: string): readonly AskedItem[] => itemsOf(own).filter(({ question }) => quotesQuestion(text, question, page))
  const isOfItem = (text: string): boolean => {
    const [first, ...others] = heldIn(text)
    return isSameQuestion(text, words) || (first === item && others.length === 0)
  }
  const isAnswer = ({ question }: Ruling): boolean => question !== null && isOfItem(question)
  const said = inChat.findLast(isAnswer)
  const known = Math.max(earlier?.number ?? 0, by?.number ?? 0)
  const isSaid = said !== undefined && said.number > known
  // Each that closed the question, also where it stands open again since.
  const closing = ended.filter((one) => one.entry.id === item.entry || (since.includes(one) && isSameQuestion(one.entry.text, words)))
  const withdrawn = taken.findLast(
    ({ ruling: one, numbers }) =>
      isMine(one) || (isInChat(one) && isAnswer(one)) || closing.some((each) => numbers.some((number) => number === each.by)),
  )
  // What closed the question may be the answer that was taken back, or one that it had taken the place of.
  const isTakenBack = withdrawn !== undefined && by === null && end?.by !== null
  // The words that ended the page hold for all of it, also where they closed a question or were said before it went out.
  const ending = counts.find(({ numbers }) => numbers.some((one) => one === own.ruling))?.ruling
  const isOfPage = (one: Ruling): boolean =>
    one.question !== null && headOf(one.question)?.[1] === page && isAmong(item, heldIn(one.question))
  const vague = counts.map(({ ruling: one }) => one).findLast((one) => one === ending || (inChat.includes(one) && isOfPage(one)))
  const settledBy = (one: Ruling | null) => {
    const numbers = counts.find(({ ruling: each }) => each === one)?.numbers ?? []
    const isForOther = ended.some((other) => other !== end && numbers.some((number) => number === other.by))
    const isForPage = itemsOf(own).length > 1 && (one === ending || (one !== null && isOfPage(one)))
    return { by: one, saysMore: one !== null && (one.sets !== null || isForOther || isForPage) }
  }
  const standing = {
    page,
    round,
    anew: later.findLast((one) => isAnew(item, itemsOf(own), itemsOf(one)))?.round ?? null,
    last: later.at(-1)?.round ?? null,
    settled: isSaid ? settledBy(said) : isLater && !isTakenBack ? settledBy(by) : null,
    unclear: vague !== undefined && vague.number > Math.max(known, said?.number ?? 0, withdrawn?.back ?? 0) ? vague : null,
    earlier,
    chain: rulings.filter(({ number }) => sent?.numbers.includes(number)),
    isTakenBack,
  }
  return { words, entry, standing }
}

/** Whether a question that names the page leaves open that it is this item's: it holds others too, or none of the page. */
const isAmong = (item: AskedItem, held: readonly AskedItem[]): boolean => held.length === 0 || (held.length > 1 && held.includes(item))

export interface Decided {
  /** What the answer says of the item. */
  readonly said: string
  /** The note it shows. */
  readonly note: string | null
  /** The ruling to record, or `null`. */
  readonly add: Omit<Ruling, 'number' | 'at' | 'session'> | null
  /** The number of the ruling that answers it already, or `null`. */
  readonly by: number | null
  /** Whether it waits for another answer of the person's. */
  readonly isOpen: boolean
}

/** What becomes of one item. `given` is `null` where the block leaves it out. */
export function decide(
  item: AskedItem,
  given: Given | null,
  { page, round, anew, last, settled, unclear, earlier, chain, isTakenBack }: Standing,
): Decided {
  const { answer, note } = given ?? { answer: null, note: null }
  const none: Decided = { said: '', note, add: null, by: null, isOpen: false }
  if (anew !== null) return { ...none, said: answersTexts.anew(round, anew, answer) }
  const own = {
    question: item.question,
    options: optionsOf(item),
    recommended: recommendedOf(item),
    reach: 'question',
    source: 'page',
    withdraws: null,
    sets: null,
    note,
    page,
    round,
    item: item.number,
  } as const

  if (answer !== null) {
    // As the person sent it before, also where a note was added since.
    if (chain.some((one) => one.marked === true && one.answer === answer && one.note === note)) {
      if (settled !== null) {
        const { by } = settled
        if (by === null) return { ...none, said: answersTexts.settled }
        // Of a mark that was taken back, what stands was said before it.
        return { ...none, said: earlier === null ? answersTexts.settledBy(by.answer) : answersTexts.outdated(answer, by.answer), by: by.number }
      }
      if (unclear !== null) return { ...none, said: answersTexts.unclear(unclear.number, unclear.answer) }
      if (earlier === null) return { ...none, said: answersTexts.takenBack, isOpen: true }
      return { ...none, said: answersTexts.answered(answer, true), note: earlier.note, by: earlier.number }
    }
    const former = settled === null ? earlier : settled.by
    const isChanged = (settled ?? earlier) !== null && former?.answer !== answer
    const said = answersTexts.answered(answer, true) + (last !== null && isChanged ? answersTexts.builtAfter(last) : '')
    // A word that says more goes on counting for the rest of it, and the newer answer is the one of this item.
    const replaces = settled?.saysMore === true ? null : (former?.number ?? null)
    return { ...none, said, add: { ...own, answer, marked: true, replaces } }
  }
  if (settled !== null) {
    const { by } = settled
    return { ...none, said: by === null ? answersTexts.settled : answersTexts.settledBy(by.answer), by: by?.number ?? null }
  }
  if (unclear !== null && note === null) return { ...none, said: answersTexts.unclear(unclear.number, unclear.answer) }
  const isMarked = earlier?.marked === true
  if (given === null) {
    if (earlier === null) return { ...none, said: answersTexts.missing, isOpen: true }
    return { ...none, said: answersTexts.stands(earlier.answer, isMarked) }
  }
  if (earlier !== null && isMarked) {
    const noted = note === null ? earlier.note : addNote(earlier.note ?? undefined, note)
    const add = noted === earlier.note ? null : { ...earlier, note: noted, replaces: earlier.number }
    return { ...none, said: answersTexts.stands(earlier.answer, true), add, by: earlier.number }
  }
  // A recommendation nobody marked is no answer once the person asks back.
  if (note !== null || own.recommended === null) return { ...none, said: answersTexts.open, isOpen: true }
  if (earlier !== null) return { ...none, said: answersTexts.answered(earlier.answer, false), by: earlier.number }
  if (isTakenBack) return { ...none, said: answersTexts.takenBack, isOpen: true }
  const add = { ...own, answer: own.recommended, marked: false, replaces: null }
  return { ...none, said: answersTexts.answered(own.recommended, false), add }
}
