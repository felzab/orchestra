// Records what the person answered on a page. The handler of a prompt calls `recordAnswers` by itself, and the coordinator
// calls the operation where that handler failed, so the same block may come twice.
//
// The order of the writes is: all rulings at once, then the open questions, then the page's round. A block that comes again
// adds no ruling, and closes what a break between them left open.
import type { EngineInterface } from 'claude-code'
import { type AskedItem, type Block, findBlock, type Given, judgeBlock, wordsFor } from '../core/block.ts'
import { askedFile, ledgerFolder, rulingsFile, workFolder } from '../core/paths.ts'
import { asAsked, asLedgerLine, asRuling, type LedgerEntry, type LedgerLine, openEntries, type Ruling } from '../core/records.ts'
import { standingRulings } from '../core/sources.ts'
import type { JsonObject, Operation, Outcome, Scope, Unreadable, Written } from '../core/types.ts'
import { look } from '../io/holder.ts'
import { addNote, closeByRuling, leaveUnanswered, matchQuestion } from '../io/questions.ts'
import { type NewRuling, recordRulings } from '../io/rulings.ts'
import { changeJson, inTurn, readJson, readLines } from '../io/store.ts'
import { maskValue } from '../io/words.ts'
import { ran, step } from '../io/work.ts'
import { answersByHand, answersSteps, answersTexts } from '../text/answers.ts'
import { ruleTexts } from '../text/rule.ts'
import { secretStrings } from '../text/secrets.ts'

export function answers($: EngineInterface): Operation {
  return {
    name: 'answers',
    summary: 'Records the answers the person gave on a page',
    input: {
      type: 'object',
      properties: { block: { type: 'string', minLength: 1, description: answersTexts.block } },
      required: ['block'],
      additionalProperties: false,
    },
    findMisfit: ({ block }) => (findBlock(block as string) === null ? answersTexts.noBlock : null),
    callers: ['coordinator'],
    changes: 'the work',
    handler: (call) => recordAnswers($, call, findBlock(call.input.block as string) as Block),
    byHand: answersByHand,
  }
}

type Told = Outcome & { readonly kind: 'ran' | 'failed' }

const failed = (text: string): Told => ({ kind: 'failed', text })

/** Records a block in the work this conversation holds, and says what became of each item, or why nothing was recorded. */
export function recordAnswers($: EngineInterface, scope: Scope, block: Block): Promise<Told> {
  // A second tap comes while the first is still being recorded, and would find none of its rulings.
  return inTurn('the answers from a page', () => record($, scope, block))
}

async function record($: EngineInterface, scope: Scope, block: Block): Promise<Told> {
  const { page, round } = block
  const standing = await look($, scope)
  if (standing.kind === 'unknown') return failed(answersTexts.tryAgain(whyShut(standing.file)))
  if (standing.kind !== 'holds') return failed(ruleTexts.notOpen)
  const folder = workFolder(scope.place.roots, standing.held.work)
  const [asked, rulings, ledger] = await step(answersSteps.read, () =>
    Promise.all([
      readJson($, askedFile(folder, page), asAsked),
      readLines($, rulingsFile(folder), asRuling),
      readLines($, ledgerFolder(folder), asLedgerLine),
    ]),
  )
  if (asked.kind === 'missing') return failed(answersTexts.noPage(page))
  // One damaged line keeps no answer from being recorded. A file that did not open may hold what was answered before.
  if (asked.kind === 'unreadable') return failed(answersTexts.tryAgain(whyShut(asked.file)))
  const shut = [...rulings.unreadable, ...ledger.unreadable].find(({ line }) => line === null)
  if (shut !== undefined) return failed(answersTexts.tryAgain(whyShut(shut)))
  const own = asked.value.rounds.find((one) => one.round === round)
  if (own === undefined) return failed(answersTexts.noRound(page, round))
  const items = itemsOf(own)
  const { given, faults } = judgeBlock(block, items)
  if (faults.length > 0) return failed(answersTexts.faulty(faults))

  const rounds = { page, own, later: asked.value.rounds.filter((one) => one.round > round) }
  const known = {
    rulings: rulings.items,
    counts: standingRulings(rulings.items),
    open: openEntries(ledger.items),
    ended: endedEntries(ledger.items),
  }
  const { kept, masked, fault } = await step(answersSteps.mask, () => maskGiven($, scope, given))
  const decided = items.map((item) => {
    const { entry, standing: before } = standingOf(item, rounds, known)
    return { item, entry, ...decide(item, kept.get(item.number) ?? null, before) }
  })

  const added = decided.flatMap(({ add }) => (add === null ? [] : [add]))
  const recorded = await step(answersSteps.record, () => recordRulings($, scope, added))
  if (recorded?.kind !== 'recorded') {
    return failed(recorded === null ? ruleTexts.notOpen : answersTexts.tryAgain(whyUnwritten(recorded)))
  }
  const numberOf = ({ add, by }: Decided): number | null =>
    add === null ? by : (recorded.numbers[added.indexOf(add)] ?? null)
  const lines = decided.map(({ item, said, note }) =>
    answersTexts.item(item.number, item.question, said, note, masked.has(item.number)),
  )
  const told = [
    lines.join('\n'),
    masked.size > 0 ? secretStrings.notKept : null,
    fault ?? recorded.fault,
  ]

  const unasked = await step(answersSteps.questions, async () => {
    const closes = decided.flatMap((one) => {
      const ruling = numberOf(one)
      const { entry } = one
      // Two items in the same words share an entry, which waits for both.
      const sharing = decided.filter((other) => entry !== null && other.entry?.id === entry.id)
      const isDone = sharing[0] === one && sharing.every((other) => numberOf(other) !== null)
      return entry === null || ruling === null || !isDone ? [] : [{ id: entry.id, ruling }]
    })
    const closed = closes.length === 0 ? null : await closeByRuling($, scope, closes)
    if (closed !== null && closed.kind !== 'written') return closed
    for (const { item, entry, note, isOpen } of decided) {
      if (!isOpen) continue
      const left = await leaveUnanswered($, scope, questionOf(item, entry, note))
      if (left !== null && left.kind !== 'opened') return left
    }
    return null
  })
  const marked =
    unasked ??
    (await step(answersSteps.mark, () =>
      changeJson($, scope, askedFile(folder, page), asAsked, (old) =>
        old === null || old.rounds.every((one) => one.round !== round || one.state === 'answered')
          ? null
          : { rounds: old.rounds.map((one) => (one.round === round ? { ...one, state: 'answered' } : one)) },
      ),
    ))
  if (marked.kind === 'written') return ran(told)
  return failed(ran([...told, answersTexts.unfinished(whyUnwritten(marked))]).text)
}

/** Why a file could not be read, for somebody who typed no command. For one of a later orchestra the reason is all of it. */
function whyShut({ path, cause, reason }: Unreadable): string {
  if (cause === 'newer') return reason
  return cause === 'broken' ? answersTexts.damaged(path, reason) : answersTexts.unopened(path, reason)
}

function whyUnwritten(written: Exclude<Written, { readonly kind: 'written' }>): string {
  if (written.kind === 'unreadable') return whyShut(written.file)
  return written.kind === 'held' ? answersTexts.held(written.path) : answersTexts.stopped
}

/** Each entry that was closed, with when, and the number of the ruling that its closing line names, or `null`. */
function endedEntries(lines: readonly LedgerLine[]) {
  const ends = new Map(lines.flatMap((line) => (line.event === 'close' ? [[line.id, line] as const] : [])))
  return openEntries(lines.filter(({ event }) => event !== 'close')).flatMap((entry) => {
    const end = ends.get(entry.id)
    if (end === undefined) return []
    const [, by] = /\bruling ([1-9]\d*)\b/i.exec(end.evidence) ?? []
    return [{ entry, at: end.at, by: by === undefined ? null : Number(by) }]
  })
}

interface Round {
  readonly round: number
  readonly at: string
  readonly items: readonly JsonObject[]
}

const itemsOf = ({ items }: Round): readonly AskedItem[] => items as unknown as readonly AskedItem[]

/** What the work's files say of rulings and questions, read once for all items. */
interface Known {
  readonly rulings: readonly Ruling[]
  readonly counts: ReturnType<typeof standingRulings>
  readonly open: readonly LedgerEntry[]
  readonly ended: ReturnType<typeof endedEntries>
}

/** Whether another round's item is the same question: by its entry, and where it has none word for word. */
const isAnew = (item: AskedItem, other: AskedItem): boolean =>
  item.entry === undefined ? other.question === item.question : other.entry === item.entry

/** What the person wrote, without its secrets, and the numbers of the items that held one. */
async function maskGiven($: EngineInterface, scope: Scope, given: ReadonlyMap<number, Given>) {
  const kept = new Map<number, Given>()
  const masked = new Set<number>()
  let fault: string | null = null
  for (const [number, { answer, note }] of given) {
    const read = await maskValue($, scope, { answer, note }, '')
    kept.set(number, read.value as unknown as Given)
    if (read.fields.length > 0) masked.add(number)
    fault ??= read.fault
  }
  return { kept, masked, fault }
}

const recommendedOf = (item: AskedItem): string | null =>
  item.recommended === undefined ? null : wordsFor(item, item.recommended)

const optionsOf = ({ kind, options = [] }: AskedItem): readonly string[] =>
  kind === 'choose' ? options.map(({ name }) => name) : ['fits', 'change']

/** The open question of an item that was not answered, in the words of its entry, by which that is found. */
const questionOf = (item: AskedItem, entry: LedgerEntry | null, note: string | null) => ({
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
function standingOf(
  item: AskedItem,
  { page, own, later }: { readonly page: string; readonly own: Round; readonly later: readonly Round[] },
  { rulings, counts, open, ended }: Known,
): { readonly entry: LedgerEntry | null; readonly standing: Standing } {
  const { round } = own
  // A note alone opens an entry that the item does not name.
  const entry = open.find(({ id }) => id === item.entry) ?? matchQuestion(open, item.question)
  const mine = counts.findLast(({ ruling: one }) => one.page === page && one.round === round && one.item === item.number)
  const earlier = mine?.ruling ?? null
  // What answered another item of this page in the same words settled that one alone.
  const isOthers = (number: number | null): boolean =>
    rulings.some((one) => one.number === number && one.page === page && one.item !== item.number)
  const since = ended.filter(({ at, by }) => Date.parse(at) >= Date.parse(own.at) && !isOthers(by))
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

interface Decided {
  /** What the answer says of the item. */
  readonly said: string
  /** The note it shows. */
  readonly note: string | null
  /** The ruling to record, or `null`. */
  readonly add: NewRuling | null
  /** The number of the ruling that answers it already, or `null`. */
  readonly by: number | null
  /** Whether it waits for another answer of the person's. */
  readonly isOpen: boolean
}

/** What becomes of one item. `given` is `null` where the block leaves it out. */
function decide(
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
