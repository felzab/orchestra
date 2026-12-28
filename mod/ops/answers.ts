// Records what the person answered on a page. The handler of a prompt calls `recordAnswers` by itself, and the coordinator
// calls the operation where that handler failed or the answers came as a notice, so the same block may come twice.
//
// The order of the writes is: all rulings at once, then the open questions, then the page's round. A block that comes again
// adds no ruling, and closes what a break between them left open.
import type { EngineInterface } from 'claude-code'
import { type Block, findBlock, type Given, judgeBlock } from '../core/block.ts'
import { askedFile, ledgerFolder, rulingsFile, workFile, workFolder } from '../core/paths.ts'
import { isFinding, isForPerson, kind as question } from '../core/questions.ts'
import { asAsked, asLedgerLine, asRuling, asWork, type LedgerEntry, openEntries } from '../core/records.ts'
import { standingRulings } from '../core/sources.ts'
import { decide, type Decided, endedEntries, itemsOf, questionOf, standingOf, takenBack } from '../core/standing-answers.ts'
import type { Operation, Outcome, Scope, Unreadable, Written } from '../core/types.ts'
import { look } from '../io/holder.ts'
import { readOpen } from '../io/ledger.ts'
import { closeByRuling, isLeaving, leaveUnanswered } from '../io/questions.ts'
import { recordRulings } from '../io/rulings.ts'
import { changeJson, inTurn, readJson, readLines } from '../io/store.ts'
import { closeLeft, leaveOpen, leftName, readLeft } from '../io/waiting.ts'
import { maskValue } from '../io/words.ts'
import { ran, step } from '../io/work.ts'
import { answersByHand, answersSteps, answersTexts } from '../text/answers.ts'
import { dialogTexts } from '../text/dialog.ts'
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

type Told = Outcome & {
  readonly kind: 'ran' | 'failed'
  /** Set where the work has ended. */
  readonly isOver?: boolean
}

const failed = (text: string): Told => ({ kind: 'failed', text })

/** Records a block in the work this conversation holds, and says what became of each item, or why nothing was recorded. */
export function recordAnswers($: EngineInterface, scope: Scope, block: Block): Promise<Told> {
  // A second tap comes while the first is still being recorded, and would find none of its rulings.
  return inTurn('the answers from a page', () => record($, scope, block))
}

async function record($: EngineInterface, scope: Scope, block: Block): Promise<Told> {
  const standing = await look($, scope)
  if (standing.kind === 'unknown') return failed(answersTexts.tryAgain(whyShut(standing.file)))
  if (standing.kind !== 'holds') return failed(ruleTexts.notOpen)
  const { work } = standing.held
  const read = await readJson($, workFile(workFolder(scope.place.roots, work)), asWork)
  // Where the record is missing or cannot be read, nothing is recorded, and the reason is given there.
  const isOver = read.kind === 'found' && read.value.end !== null
  return { ...(await recordIn($, scope, { work, isOver }, block)), isOver }
}

async function recordIn(
  $: EngineInterface,
  scope: Scope,
  { work, isOver }: { readonly work: string; readonly isOver: boolean },
  block: Block,
): Promise<Told> {
  const { page, round } = block
  const folder = workFolder(scope.place.roots, work)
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
    taken: takenBack(rulings.items),
    open: openEntries(ledger.items),
    ended: endedEntries(ledger.items),
  }
  const { kept, masked, fault } = await step(answersSteps.mask, () => maskGiven($, scope, given))
  const decided = items.map((item) => {
    const { words, entry, standing: before } = standingOf(item, rounds, known)
    return { item, words, entry, ...decide(item, kept.get(item.number) ?? null, before) }
  })

  const added = decided.flatMap(({ add }) => (add === null ? [] : [add]))
  const recorded = await step(answersSteps.record, () => recordRulings($, scope, added))
  if (recorded?.kind !== 'recorded') {
    return failed(recorded === null ? ruleTexts.notOpen : answersTexts.tryAgain(whyUnwritten(recorded)))
  }
  const numberOf = ({ add, by }: Decided): number | null =>
    add === null ? by : (recorded.numbers[added.indexOf(add)] ?? null)
  const lines = decided.map((one) => {
    const { number, question } = one.item
    return answersTexts.item({ number, question, ruling: numberOf(one) }, one.said, one.note, masked.has(number))
  })
  /** An item that names no entry can lead to the one another item names. */
  const sharing = ({ entry }: (typeof decided)[number]) => decided.filter((other) => entry !== null && other.entry?.id === entry.id)
  const answerOf = ({ add, by }: Decided): string => (add ?? rulings.items.find(({ number }) => number === by))?.answer ?? ''
  const isLeft = (one: (typeof decided)[number]): boolean =>
    one.entry !== null && sharing(one).every((other) => other.entry !== null && isLeaving(other.entry, answerOf(other)))
  /** A finding that an earlier answer left is theirs by that ruling. One that was given to an item since is no question any more. */
  const isDue = ({ kind, ruling: held = Infinity }: LedgerEntry, ruling: number): boolean => kind === question || held < ruling
  const findings = decided.flatMap((one) => {
    const ruling = numberOf(one)
    if (isOver || ruling === null || one.entry === null || !isFinding(one.entry)) return []
    return isLeft(one) || !isDue(one.entry, ruling) ? [] : [dialogTexts.finding(one.entry.id, ruling)]
  })
  const told = [
    lines.join('\n'),
    !isOver && decided.some((one) => numberOf(one) !== null) ? answersTexts.reach : null,
    ...findings,
    masked.size > 0 ? secretStrings.notKept : null,
    fault ?? recorded.fault,
  ]

  const unasked = await step(answersSteps.questions, async () => {
    const closes = decided.flatMap((one) => {
      const ruling = numberOf(one)
      const { entry } = one
      // Of an ended work a question can be closed and still stand in the project's list, where a call broke off between.
      const id = entry?.id ?? (isOver ? one.item.entry : undefined)
      // An entry that two share waits for both.
      const both = sharing(one)
      const isDone = entry === null || (both[0] === one && both.every((other) => numberOf(other) !== null))
      if (id === undefined || ruling === null || !isDone || (entry !== null && !isDue(entry, ruling))) return []
      return [{ id, ruling, isLeft: isLeft(one), isOpen: entry !== null }]
    })
    const over = closes.filter((one) => isOver && !one.isLeft)
    const here = closes.filter((one) => !over.includes(one))
    const written = here.length === 0 ? null : await closeByRuling($, scope, here)
    const closed = written === null || written.kind === 'written' ? await closeOver($, scope, work, over) : written
    if (closed !== null && closed.kind !== 'written') return closed
    // A block that comes again finds a finding that was left in the ledger already, and may not find it in the list.
    const kept = decided.filter(isLeft).flatMap(({ entry }) => entry?.id ?? [])
    for (const { item, words, entry, note, isOpen } of decided) {
      if (!isOpen) continue
      const left = await leaveUnanswered($, scope, questionOf(item, words, entry !== null && isForPerson(entry) ? entry : null, note))
      if (left !== null && left.kind !== 'opened') return left
      if (left !== null) kept.push(left.id)
    }
    if (!isOver || kept.length === 0) return null
    const { items: entries } = await readOpen($, scope, work)
    const listed = await leaveOpen($, scope, work, entries.filter(({ id }) => kept.includes(id)))
    return listed.map(({ written }) => written).find((written) => written.kind !== 'written') ?? null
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

/**
 * Closes questions of a work that has ended, in its ledger and in the project's list, which each start shows. One that is
 * closed already is closed once more only where the list still has it.
 */
async function closeOver(
  $: EngineInterface,
  scope: Scope,
  work: string,
  closes: readonly { readonly id: string; readonly ruling: number; readonly isOpen: boolean }[],
): Promise<Written | null> {
  for (const { id, ruling, isOpen } of closes) {
    if (!isOpen && (await readLeft($, scope, leftName(work, id))).kind === 'missing') continue
    const closed = await closeLeft($, scope, { work, id }, 'answered', `ruling ${String(ruling)}`)
    if (closed.kind !== 'written') return closed
  }
  return null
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
