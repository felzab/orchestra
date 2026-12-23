// What becomes of each item a page's block answers, against what was said of it before: in an earlier block of the same
// round, in a later round, in the dialog or in the chat. From plain facts, so nothing is read or written here.
import { answersTexts } from '../text/answers.ts'
import { type AskedItem, type Given, wordsFor } from './block.ts'
import { addNote, isSameQuestion, matchQuestion } from './questions.ts'
import { type LedgerEntry, type LedgerLine, openEntries, type Ruling } from './records.ts'
import { standingRulings } from './sources.ts'
import type { JsonObject } from './types.ts'

/** Each entry that was closed, with when, and the number of the ruling that its closing line names, or `null`. */
export function endedEntries(lines: readonly LedgerLine[]) {
  const ends = new Map(lines.flatMap((line) => (line.event === 'close' ? [[line.id, line] as const] : [])))
  return openEntries(lines.filter(({ event }) => event !== 'close')).flatMap((entry) => {
    const end = ends.get(entry.id)
    if (end === undefined) return []
    const [, by] = /\bruling ([1-9]\d*)\b/i.exec(end.evidence) ?? []
    return [{ entry, at: end.at, by: by === undefined ? null : Number(by) }]
  })
}

/**
 * The number of the standing ruling that a new answer to this question ends though nobody names it, or `null`: a page's
 * recommendation that the person left as it was. `question` is without its secrets, as a ruling holds it.
 */
export const unmarkedFor = (question: string, rulings: readonly Ruling[]): number | null =>
  standingRulings(rulings).findLast(
    ({ ruling: { source, marked, question: asked } }) =>
      source === 'page' && marked === false && asked !== null && isSameQuestion(asked, question),
  )?.ruling.number ?? null

interface Round {
  readonly round: number
  readonly at: string
  readonly items: readonly JsonObject[]
}

export const itemsOf = ({ items }: Round): readonly AskedItem[] => items as unknown as readonly AskedItem[]

/** What the work's files say of rulings and questions, read once for all items. */
interface Known {
  readonly rulings: readonly Ruling[]
  readonly counts: ReturnType<typeof standingRulings>
  readonly open: readonly LedgerEntry[]
  readonly ended: ReturnType<typeof endedEntries>
}

/**
 * Whether another round's item is the same question: by its entry, or by its words, since an answer closes the entry and a
 * page takes no closed one.
 */
const isAnew = (item: AskedItem, other: AskedItem): boolean =>
  (item.entry !== undefined && other.entry === item.entry) || isSameQuestion(item.question, other.question)

const recommendedOf = (item: AskedItem): string | null =>
  item.recommended === undefined ? null : wordsFor(item, item.recommended)

const optionsOf = ({ kind, options = [] }: AskedItem): readonly string[] =>
  kind === 'choose' ? options.map(({ name }) => name) : ['fits', 'change']

/** The open question of an item that was not answered, in the words of its entry, by which that is found. */
export const questionOf = (item: AskedItem, entry: LedgerEntry | null, note: string | null) => ({
  question: entry?.text ?? item.question,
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
   * Set where the question was closed since, in the dialog or by the person's words in the chat, with the ruling that did it,
   * where the entry names one that still counts.
   */
  readonly settled: { readonly by: Ruling | null } | null
  /** What counts of an earlier block of the same round, or `null`. */
  readonly earlier: Ruling | null
  /** That ruling, and each with the same answer that it took the place of. */
  readonly chain: readonly Ruling[]
}

/** The open question of an item, or `null`, and what was said of it before this block. */
export function standingOf(
  item: AskedItem,
  { page, own, later }: { readonly page: string; readonly own: Round; readonly later: readonly Round[] },
  { rulings, counts, open, ended }: Known,
): { readonly entry: LedgerEntry | null; readonly standing: Standing } {
  const { round } = own
  // A note alone opens an entry that the item does not name.
  const entry = open.find(({ id }) => id === item.entry) ?? matchQuestion(open, item.question)
  const mine = counts.findLast(({ ruling: one }) => one.page === page && one.round === round && one.item === item.number)
  const earlier = mine?.ruling ?? null
  const since = ended.filter(({ at }) => Date.parse(at) >= Date.parse(own.at))
  const found = entry === null ? matchQuestion(since.map((one) => one.entry).reverse(), item.question) : null
  const end = ended.find((one) => one.entry.id === (found?.id ?? item.entry))
  const isLater =
    end !== undefined &&
    (earlier === null || (end.by === null ? Date.parse(end.at) > Date.parse(earlier.at) : end.by > earlier.number))
  const by = counts.find(({ numbers }) => numbers.some((one) => one === end?.by))?.ruling ?? null
  const standing = {
    page,
    round,
    anew: later.findLast((one) => itemsOf(one).some((other) => isAnew(item, other)))?.round ?? null,
    last: later.at(-1)?.round ?? null,
    settled: isLater ? { by } : null,
    earlier,
    chain: rulings.filter(({ number }) => mine?.numbers.includes(number)),
  }
  return { entry, standing }
}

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
  { page, round, anew, last, settled, earlier, chain }: Standing,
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
    if (earlier !== null && chain.some((one) => one.marked === true && one.answer === answer && one.note === note)) {
      return { ...none, said: answersTexts.answered(answer, true), note: earlier.note, by: earlier.number }
    }
    const former = settled === null ? earlier : settled.by
    const isChanged = (settled ?? earlier) !== null && former?.answer !== answer
    const said = answersTexts.answered(answer, true) + (last !== null && isChanged ? answersTexts.builtAfter(last) : '')
    return { ...none, said, add: { ...own, answer, marked: true, replaces: former?.number ?? null } }
  }
  if (settled !== null) return { ...none, said: answersTexts.settled }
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
  const add = { ...own, answer: own.recommended, marked: false, replaces: null }
  return { ...none, said: answersTexts.answered(own.recommended, false), add }
}
