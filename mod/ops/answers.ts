// Records what the person answered on a page. The handler of a prompt calls `recordAnswers` by itself, and the coordinator
// calls the operation where that handler failed, so the same block may come twice.
//
// The order of the writes is: all rulings at once, then the open questions, then the page's round. A block that comes again
// adds no ruling, and closes what a break between them left open.
import type { EngineInterface } from 'claude-code'
import { type AskedItem, type Block, findBlock, type Given, judgeBlock, wordsFor } from '../core/block.ts'
import { askedFile, rulingsFile, workFolder } from '../core/paths.ts'
import { asAsked, asRuling, type LedgerEntry, type Ruling } from '../core/records.ts'
import { standingRulings } from '../core/sources.ts'
import type { Operation, Outcome, Scope } from '../core/types.ts'
import { look } from '../io/holder.ts'
import { readOpen } from '../io/ledger.ts'
import { addNote, closeByRuling, leaveUnanswered } from '../io/questions.ts'
import { type NewRuling, recordRulings } from '../io/rulings.ts'
import { changeJson, inTurn, readJson, readLines } from '../io/store.ts'
import { maskValue } from '../io/words.ts'
import { endUnwritten, nameFile, ran, step } from '../io/work.ts'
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
  if (standing.kind === 'unknown') return failed(answersTexts.unrecorded(nameFile(standing.file)))
  if (standing.kind !== 'holds') return failed(ruleTexts.notOpen)
  const folder = workFolder(scope.place.roots, standing.held.work)
  const [asked, rulings, ledger] = await step(answersSteps.read, () =>
    Promise.all([
      readJson($, askedFile(folder, page), asAsked),
      readLines($, rulingsFile(folder), asRuling),
      readOpen($, scope),
    ]),
  )
  if (asked.kind === 'missing') return failed(answersTexts.noPage(page))
  // One damaged line keeps no answer from being recorded. A file that did not open may hold what was answered before.
  const shut =
    asked.kind === 'unreadable'
      ? asked.file
      : [...rulings.unreadable, ...ledger.unreadable].find(({ line }) => line === null)
  if (asked.kind === 'unreadable' || shut !== undefined) {
    return failed(answersTexts.unrecorded(shut === undefined ? '' : nameFile(shut)))
  }
  const own = asked.value.rounds.find((one) => one.round === round)
  if (own === undefined) return failed(answersTexts.noRound(page, round))
  const items = own.items as unknown as readonly AskedItem[]
  const { given, faults } = judgeBlock(block, items)
  if (faults.length > 0) return failed(answersTexts.faulty(faults))

  const later = asked.value.rounds.filter((one) => one.round > round)
  const earlier = standingRulings(rulings.items)
    .map(({ ruling }) => ruling)
    .filter((one) => one.page === page && one.round === round)
  const { kept, masked, fault } = await step(answersSteps.mask, () => maskGiven($, scope, given))
  const decided = items.map((item) => {
    const asksAnew = later.findLast((one) => (one.items as unknown as readonly AskedItem[]).some(isAnew(item)))
    const entry = ledger.items.find(({ id }) => id === item.entry) ?? null
    return {
      item,
      entry,
      ...decide(item, kept.get(item.number) ?? null, {
        page,
        round,
        later: asksAnew?.round ?? null,
        isLate: later.length > 0,
        isClosed: item.entry !== undefined && entry === null,
        earlier: earlier.findLast((one) => one.item === item.number) ?? null,
      }),
    }
  })

  const added = decided.flatMap(({ add }) => (add === null ? [] : [add]))
  const recorded = await step(answersSteps.record, () => recordRulings($, scope, added))
  if (recorded?.kind !== 'recorded') {
    return failed(answersTexts.unrecorded(endUnwritten(recorded)?.text ?? ruleTexts.notOpen))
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
      return one.entry === null || ruling === null ? [] : [{ id: one.entry.id, ruling }]
    })
    const closed = closes.length === 0 ? null : endUnwritten(await closeByRuling($, scope, closes))
    if (closed !== null) return closed
    for (const { item, entry, note, isOpen } of decided) {
      if (!isOpen || note === null) continue
      const left = await leaveUnanswered($, scope, questionOf(item, entry, note))
      const unleft = left === null || left.kind === 'opened' ? null : endUnwritten(left)
      if (unleft !== null) return unleft
    }
    return null
  })
  const unmarked =
    unasked ??
    endUnwritten(
      await step(answersSteps.mark, () =>
        changeJson($, scope, askedFile(folder, page), asAsked, (old) =>
          old === null || old.rounds.every((one) => one.round !== round || one.state === 'answered')
            ? null
            : { rounds: old.rounds.map((one) => (one.round === round ? { ...one, state: 'answered' } : one)) },
        ),
      ),
    )
  return unmarked === null ? ran(told) : failed(ran([...told, answersTexts.unfinished(unmarked.text)]).text)
}

/** Whether another round's item is the same question: by its entry, and where it has none word for word. */
const isAnew =
  (item: AskedItem) =>
  (other: AskedItem): boolean =>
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

/** The open question of an item with a note alone, in the words of its entry, by which that is found. */
const questionOf = (item: AskedItem, entry: LedgerEntry | null, note: string) => ({
  question: entry?.text ?? item.question,
  options: optionsOf(item),
  recommended: recommendedOf(item),
  note,
})

interface Standing {
  readonly page: string
  readonly round: number
  /** The latest later round that asks the question anew, or `null`. */
  readonly later: number | null
  /** Whether any later round was built. */
  readonly isLate: boolean
  /** Whether the item names an entry that is not open any more. */
  readonly isClosed: boolean
  /** What counts of an earlier block of the same round, or `null`. */
  readonly earlier: Ruling | null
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
  { page, round, later, isLate, isClosed, earlier }: Standing,
): Decided {
  const none: Decided = { said: '', note: given?.note ?? null, add: null, by: earlier?.number ?? null, isOpen: false }
  if (later !== null) return { ...none, said: answersTexts.anew(round, later), by: null }
  const answer = given?.answer ?? null
  const note = given?.note ?? null
  const own = {
    question: item.question,
    options: optionsOf(item),
    recommended: recommendedOf(item),
    reach: 'question',
    source: 'page',
    withdraws: null,
    sets: null,
    page,
    round,
    item: item.number,
  } as const

  if (earlier !== null) {
    const isMarked = earlier.marked === true
    const noted = note === null ? earlier.note : addNote(earlier.note ?? undefined, note)
    // A pick that names no note takes none away, so the first block once more changes nothing a second one added.
    const isSame = answer === earlier.answer && noted === earlier.note
    if (answer !== null && !isSame && !isLate) {
      const add = { ...own, answer, note, marked: true, replaces: earlier.number }
      return { ...none, said: answersTexts.answered(answer, true), add }
    }
    if (isSame) return { ...none, said: answersTexts.answered(answer, true), note: earlier.note }
    // Left as recommended before and now once more.
    if (given !== null && answer === null && note === null && !isMarked) {
      return { ...none, said: answersTexts.answered(earlier.answer, false) }
    }
    const isAdded = answer === null && noted !== earlier.note
    const add = isAdded ? { ...earlier, note: noted, replaces: earlier.number } : null
    return { ...none, said: answersTexts.stands(earlier.answer, isMarked), add }
  }

  if (isClosed && (isLate || (answer === null && note === null))) return { ...none, said: answersTexts.settled }
  if (answer !== null) {
    return { ...none, said: answersTexts.answered(answer, true), add: { ...own, answer, note, marked: true, replaces: null } }
  }
  if (given === null) return { ...none, said: answersTexts.missing, isOpen: true }
  const advised = own.recommended
  if (note !== null || advised === null) return { ...none, said: answersTexts.open, isOpen: true }
  const add = { ...own, answer: advised, note, marked: false, replaces: null }
  return { ...none, said: answersTexts.answered(advised, false), add }
}
