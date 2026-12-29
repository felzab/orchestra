// Records what the person answered on a page. The handler of a prompt calls `recordAnswers` by itself, and the coordinator
// calls the operation where that handler failed, so the same block may come twice. Where they came as a notice, which
// Claude Code does not take for the person's own word, the coordinator names the page and the comment's thread: it is read
// here, and the person says whether these are their answers.
//
// The order of the writes is: all rulings at once, then the open questions, then the page's round. A block that comes again
// adds no ruling, and closes what a break between them left open.
import type { EngineInterface } from 'claude-code'
import { type AskedItem, type Block, findBlock, type Given, judgeBlock, wordsFor } from '../core/block.ts'
import { threadOf } from '../core/comment-frame.ts'
import { askedFile, ledgerFolder, rulingsFile, workFolder } from '../core/paths.ts'
import { isForPerson } from '../core/questions.ts'
import { asAsked, asLedgerLine, asRuling, openEntries } from '../core/records.ts'
import { standingRulings } from '../core/sources.ts'
import { decide, type Decided, endedEntries, itemsOf, questionOf, standingOf, takenBack } from '../core/standing-answers.ts'
import type { Call, Operation, Outcome, Scope, Unreadable, Written } from '../core/types.ts'
import { readAtHand } from '../io/at-hand.ts'
import { readOpen } from '../io/ledger.ts'
import { askInParts } from '../io/long-question.ts'
import { readSent, ruleOn } from '../io/publish.ts'
import { closeByRuling, leaveUnanswered } from '../io/questions.ts'
import { recordRulings } from '../io/rulings.ts'
import { changeJson, inTurn, readJson, readLines } from '../io/store.ts'
import { closeLeft, leaveOpen, leftName, readLeft } from '../io/waiting.ts'
import { maskValue, maskWords } from '../io/words.ts'
import { ran, step } from '../io/work.ts'
import { answersSteps, answersTexts } from '../text/answers.ts'
import { ruleTexts } from '../text/rule.ts'
import { secretStrings } from '../text/secrets.ts'

export function answers($: EngineInterface): Operation {
  return {
    name: 'answers',
    summary: 'Records the answers the person gave on a page',
    input: {
      type: 'object',
      properties: {
        page: { type: 'string', pattern: '^[a-z0-9]{4}$', description: answersTexts.page },
        thread: { type: 'string', minLength: 1, description: answersTexts.thread },
        block: { type: 'string', minLength: 1, description: answersTexts.block },
      },
      additionalProperties: false,
    },
    findMisfit: ({ page, thread, block }) => {
      if ((page === undefined) !== (thread === undefined) || (page === undefined) === (block === undefined)) return answersTexts.oneOfTwo
      return block !== undefined && findBlock(block as string) === null ? answersTexts.noBlock : null
    },
    callers: ['coordinator'],
    changes: 'the work',
    handler: (call) => {
      const { page, thread, block } = call.input as Readonly<Record<'page' | 'thread', string>> & { readonly block?: string }
      return block === undefined ? takeSent($, call, page, thread) : recordAnswers($, call, findBlock(block) as Block, threadOf(block))
    },
  }
}

type Told = Outcome & {
  readonly kind: 'ran' | 'failed'
  /** Set where the work has ended. */
  readonly isOver?: boolean
  /** Set where nothing is to be done, since what this press of the button sent is recorded already. */
  readonly isAgain?: boolean
  /** Set where this work has no such page. */
  readonly isElsewhere?: boolean
}

const failed = (text: string): Told => ({ kind: 'failed', text })

/**
 * The threads whose answers this conversation has recorded. One press of the button can come both as a message and as a
 * notice, in either order. After a reload the second is weighed as any block that comes again.
 */
const recorded = new Set<string>()
export const isRecorded = (thread: string | null): boolean => thread !== null && recorded.has(thread)

/** Reads what the button of a page sent, and records it once the person has said that it is theirs. */
async function takeSent($: EngineInterface, call: Call, page: string, thread: string): Promise<Told> {
  if (isRecorded(thread)) return ran([answersTexts.again])
  const found = await readAtHand($, call)
  if (found.kind === 'unreadable') return failed(answersTexts.tryAgain(whyShut(found.file)))
  if (found.kind !== 'found') return failed(ruleTexts.notOpen)
  const asked = await step(answersSteps.read, () => readJson($, askedFile(found.folder, page), asAsked))
  if (asked.kind === 'missing') return failed(answersTexts.noPage(page))
  if (asked.kind === 'unreadable') return failed(answersTexts.tryAgain(whyShut(asked.file)))
  const { link, rounds } = asked.value
  if (link === null) return failed(answersTexts.noLink(page))
  // No dialog opens for them now, and what they sent stands on the page until they are back.
  if (found.work.away !== undefined) return failed(answersTexts.away(page, thread))

  const rule = await ruleOn($, 'read_comments')
  if (rule === 'missing') return failed(answersTexts.unread(link, answersTexts.noTools))
  if (rule === 'deny') return failed(answersTexts.unread(link, answersTexts.denied))
  const sent = await step(answersSteps.readSent, () => readSent($, link, thread))
  if (sent.kind === 'failed') return failed(answersTexts.unread(link, answersTexts.said(sent.why)))
  const block = findBlock(sent.value.text)
  if (block?.page !== page) return failed(answersTexts.noAnswers)
  if (!sent.value.isOwner) return failed(answersTexts.notTheirs(link))
  const own = rounds.find(({ round }) => round === block.round)
  if (own === undefined) return failed(answersTexts.noRound(page, block.round))
  const items = itemsOf(own)
  const { given, faults } = judgeBlock(block, items)
  if (faults.length > 0) return failed(answersTexts.faulty(faults))

  const no = await askWhether($, call, items, given, block, { link, thread })
  return no === null ? recordAnswers($, call, block, thread) : failed(no)
}

/** Asks the person whether these are their answers, and gives why nothing is recorded, or `null` for a yes. */
async function askWhether(
  $: EngineInterface,
  call: Call,
  items: readonly AskedItem[],
  given: ReadonlyMap<number, Given>,
  block: Block,
  { link, thread }: { readonly link: string; readonly thread: string },
): Promise<string | null> {
  const others = items.flatMap((item) => {
    const { answer = null, note = null } = given.get(item.number) ?? {}
    const isAsRecommended = answer === null || (item.recommended !== undefined && answer === wordsFor(item, item.recommended))
    return isAsRecommended && note === null ? [] : [answersTexts.differs(item.number, item.short ?? item.question, answer, note)]
  })
  const { yes, no } = answersTexts
  const asked = await askInParts($, { ...answersTexts.areTheyYours(given.size, others), options: [yes, no], no })
  if (asked.kind === 'closed') return answersTexts.closed(block.page, thread)
  const shown = answersTexts.asSent((await maskWords($, call, block.text)).text)
  if (asked.kind === 'notOpened') return `${answersTexts.notAsked(asked.reason)}\n\n${shown}`
  const { words } = asked
  if (words === yes) return null
  if (words === no) return answersTexts.notRight(link)
  return `${answersTexts.ownWords((await maskWords($, call, words)).text)}\n\n${shown}`
}

/**
 * Records a block in the work this conversation holds, and says what became of each item, or why nothing was recorded.
 * `thread` is that of the comment it came in.
 */
export function recordAnswers($: EngineInterface, scope: Scope, block: Block, thread: string | null): Promise<Told> {
  // A second tap comes while the first is still being recorded, and would find none of its rulings.
  return inTurn('the answers from a page', async () => {
    if (isRecorded(thread)) return { ...ran([answersTexts.again]), isAgain: true }
    const told = await record($, scope, block)
    if (told.kind === 'ran' && thread !== null) recorded.add(thread)
    return told
  })
}

async function record($: EngineInterface, scope: Scope, block: Block): Promise<Told> {
  const found = await readAtHand($, scope)
  if (found.kind === 'unreadable') return failed(answersTexts.tryAgain(whyShut(found.file)))
  if (found.kind !== 'found') return failed(ruleTexts.notOpen)
  const { held, work } = found
  const isOver = work.end !== null
  return { ...(await recordIn($, scope, { work: held.work, isOver }, block)), isOver }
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
  if (asked.kind === 'missing') return { ...failed(answersTexts.noPage(page)), isElsewhere: true }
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
  const numbered = await step(answersSteps.record, () => recordRulings($, scope, added))
  if (numbered?.kind !== 'recorded') {
    return failed(numbered === null ? ruleTexts.notOpen : answersTexts.tryAgain(whyUnwritten(numbered)))
  }
  const numberOf = ({ add, by }: Decided): number | null =>
    add === null ? by : (numbered.numbers[added.indexOf(add)] ?? null)
  const lines = decided.map((one) => {
    const { number, question } = one.item
    return answersTexts.item({ number, question, ruling: numberOf(one) }, one.said, one.note, masked.has(number))
  })
  /** An item that names no entry can lead to the one another item names. */
  const sharing = ({ entry }: (typeof decided)[number]) => decided.filter((other) => entry !== null && other.entry?.id === entry.id)
  const told = [
    lines.join('\n'),
    !isOver && decided.some((one) => numberOf(one) !== null) ? answersTexts.reach : null,
    masked.size > 0 ? secretStrings.notKept : null,
    fault ?? numbered.fault,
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
      return id === undefined || ruling === null || !isDone ? [] : [{ id, ruling, isOpen: entry !== null }]
    })
    const closed = closes.length === 0 ? null : await (isOver ? closeOver($, scope, work, closes) : closeByRuling($, scope, closes))
    if (closed !== null && closed.kind !== 'written') return closed
    const kept: string[] = []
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
