// The last round of fixes, after which only the person grants another.
import type { EngineInterface } from 'claude-code'
import { begunAt, buildersOn, countRounds, findingsOn, type Rounds, roundsOf } from '../core/covered.ts'
import { isWriter } from '../core/jobs.ts'
import { asOneLine } from '../core/one-line.ts'
import { readFacts } from '../core/order.ts'
import { reportFile, rulingsFile, workFile } from '../core/paths.ts'
import { isForPerson, isSameQuestion, matchQuestion } from '../core/questions.ts'
import { acceptedOf } from '../core/ready.ts'
import { asReport, asRuling, asWork, isOfKind, type LedgerEntry, openEntries, type PlannedItem, type Ruling } from '../core/records.ts'
import { standingRulings } from '../core/sources.ts'
import type { BriefRefusal, DispatchHold, RefusalFacts, Scope } from '../core/types.ts'
import { readSettings } from '../io/config.ts'
import { findLiveSession } from '../io/holder.ts'
import { asDialogRuling } from '../io/kept-answers.ts'
import { closeByRuling, holdForPerson, leaveUnanswered } from '../io/questions.ts'
import { changeEntry, enter, givenItems } from '../io/ledger.ts'
import { askInParts } from '../io/long-question.ts'
import { FileShut, readStand, type Stand } from '../io/readings.ts'
import { recordRulings } from '../io/rulings.ts'
import { inTurn, readJson, readLines } from '../io/store.ts'
import { unlandedAgents } from '../io/unlanded-agents.ts'
import { orderOf } from '../io/week-held.ts'
import { endUnwritten, nameFile } from '../io/work.ts'
import { coveredTexts as texts } from '../text/covered.ts'
import { settleRefusal } from './do.ts'
import { isAskedSince, smallOnWork } from './landing-reading.ts'
import { orderFreshWriter } from './review-fresh.ts'

export function fixRefusal($: EngineInterface): BriefRefusal {
  return {
    name: 'fix rounds',
    // Only the person's answer grants another round.
    isPassable: false,
    ask: ({ job, item, folder, scope, input }) =>
      isWriter(job) ? whyNoFix($, scope, folder, { id: item.id, job, agent: null, call: callOf(job, input) }) : Promise.resolve(null),
  }
}

/** An order as the question holds it, so that the same call made again is told from another one for the same item. */
function callOf(job: string, input: RefusalFacts['input'] | undefined): string {
  const { findings = [], after } = (input ?? {}) as { readonly findings?: readonly string[]; readonly after?: string }
  return [job, ...(after === undefined ? [] : [`after ${after}`]), ...[...findings].sort()].join(' ')
}

/**
 * The same, for the message that would start a writer on another fix, and once more for the start of one. Behind the first
 * repair a message for what is small alone is refused too, and one to a writer that is dear to wake goes to a new one, as one to a
 * writer whose work another has taken up goes to that other. `override` passes both.
 */
export function roundsHold($: EngineInterface): DispatchHold {
  return {
    name: 'fix rounds',
    ask: async (scope, agent) => {
      const live = agent === '' ? null : await findLiveSession($, scope)
      const order = live === null ? null : await orderOf($, live, agent)
      if (live === null || order === null || order.item === null || !isWriter(order.job)) return null
      const sentence = await whyNoFix($, scope, live.folder, { id: order.item, job: order.job, agent, call: `to ${agent}` })
      if (sentence !== null) return { trigger: 'rounds', sentence }
      const reason = await whySmallWaits($, scope, live.folder, order.item, agent)
      // A pass is for all that would keep this message, so it goes to this writer then.
      const deny =
        reason === null
          ? await orderFreshWriter($, scope, live.folder, agent)
          : (await settleRefusal($, scope, 'SendMessage', null, { reason, instead: null, isPassable: true })).deny
      // The next step is another call, of the landing, the reading before it or a new writer, so the message waits in no ledger,
      // as one that meets a landing.
      return deny === null ? null : { trigger: `landed:${agent}`, sentence: deny }
    },
  }
}

/**
 * Why a message to this writer would only begin another round of small findings, or `null`: its accepted work was mended, and
 * nothing that matters is open on it. Where somebody has still to read the repair, that comes first. One about anything else
 * goes: about a landing that stopped at its work, what the person asked for since, its own question, also once the person's
 * answer has closed that, or what waited for their word on another round.
 */
async function whySmallWaits($: EngineInterface, scope: Scope, folder: string, id: string, agent: string): Promise<string | null> {
  const stand = await readStand($, folder).catch((error: unknown) => {
    // The message was not held for such a file before, and `status` names it.
    if (error instanceof FileShut) return null
    throw error
  })
  if (stand === null || acceptedOf(id, stand)?.agent.name !== agent) return null
  const judged = stand.log.findLastIndex((line) => isOfKind(line, 'judged') && line.agent === agent)
  const isStopped = stand.log.slice(judged).some((line) => isOfKind(line, 'notLanded') && line.agent === agent)
  const since = Date.parse(stand.log[judged]?.at ?? '')
  const questions = stand.ledger.flatMap((line) => (line.event === 'open' && line.kind === 'question' && line.agent === agent ? [line.id] : []))
  const isRuled = stand.ledger.some((line) => line.event === 'close' && line.how === 'ruled' && questions.includes(line.id) && Date.parse(line.at) >= since)
  const isAwaited = isRuled || stand.entries.some((one) => one.agent === agent && (one.kind === 'question' || one.trigger === 'rounds'))
  const requirements = stand.plan.items?.find((one) => one.id === id)?.requirements ?? []
  if (isStopped || isAwaited || isAskedSince(stand, requirements)) return null
  const left = await smallOnWork($, scope, await letStand($, scope, stand), id)
  if (left === null) return null
  if (left.gap !== null) return texts.gap(left.gap, { by: agent })
  return left.agent === null ? null : texts.smallWait(left, true)
}

/** The call that is held back, as `callOf` or a message has it. `agent` is whom it starts, or `null` for an order. */
interface HeldCall {
  readonly id: string
  readonly job: string
  readonly agent: string | null
  readonly call: string
}

/**
 * Why no further fix begins on an item, or `null`. The person is asked once for each item and round, whichever way the fix
 * would begin, and their answer is found again in the record. A question that waits for them is not put a second time.
 */
function whyNoFix($: EngineInterface, scope: Scope, folder: string, { id, job, agent, call }: HeldCall): Promise<string | null> {
  // The call of an agent and its start ask one behind the other, and two calls can come at once.
  return inTurn(`${folder}: the rounds of ${id}`, async () => {
    try {
      // `review` counts here each fix it has a reader read, so with none no round is over, and no other file is asked.
      const work = await readJson($, workFile(folder), asWork)
      if (work.kind === 'found' && work.value.sessions.every(({ stages = [] }) => stages.every(({ fixes = 0 }) => fixes === 0))) {
        return null
      }
      const stand = await readStand($, folder)
      const item = stand.plan.items?.find((one) => one.id === id)
      if (item === undefined) return null
      // Its record is written before the start asks, and gets its id once the agent has begun.
      const hasBegun = stand.helpers.some((one) => one.name === agent && (one.agentId ?? null) !== null)
      const isAnew = job === 'build' && !hasBegun && (await isGone($, scope, stand, item, agent))
      await dropStale($, scope, stand, isAnew ? id : null)
      if (isAnew) return null
      for (const of of allRounds) {
        const { why, left } = await judgeRounds($, scope, stand, item, of)
        const said = left === null ? why : await askPerson($, scope, stand, left, call)
        if (said !== null) return said
      }
      return null
    } catch (error) {
      if (error instanceof FileShut) return nameFile(error.file)
      throw error
    }
  })
}

const allRounds: readonly Rounds[] = ['part', 'whole']

/**
 * Whether nothing of an item stands but the agent that is starting, as after its work was taken back or given up. `readyItems`
 * then gives it as one to be built anew, which is no further round of fixes, though those it has had count on for the next one.
 */
async function isGone($: EngineInterface, scope: Scope, { work }: Stand, { id, landed }: PlannedItem, starting: string | null): Promise<boolean> {
  return landed === undefined && !(await unlandedAgents($, scope, work.name)).items.some(({ name, item }) => item === id && name !== starting)
}

/** Whether a fix of the item that waited for the person's word on another round may begin: they gave it, or nothing asks for it. */
export async function mayGoOn($: EngineInterface, scope: Scope, stand: Stand, id: string): Promise<boolean> {
  const item = stand.plan.items?.find((one) => one.id === id)
  if (item === undefined) return false
  for (const of of allRounds) {
    const { why, left } = await judgeRounds($, scope, stand, item, of)
    if (why !== null || left !== null) return false
  }
  return true
}

/** Why no further fix begins by the person's word on these rounds, or `left`, which they are to be asked about first. */
async function judgeRounds(
  $: EngineInterface,
  scope: Scope,
  stand: Stand,
  item: PlannedItem,
  of: Rounds,
): Promise<{ readonly why: string | null; readonly left: Left | null }> {
  const { id, title } = item
  const free = { why: null, left: null }
  const rounds = countRounds(id, stand, of)
  if (rounds === 0) return free
  const { inForce } = await readSettings($, scope)
  if (rounds < Number(inForce.reviewFixRounds.value)) return free
  const head = texts.asks(id, title, rounds, of === 'whole')
  const answer = answerTo(head, await readRulings($, stand.folder))
  const isAccepted = answer !== null && isOption(answer.answer, texts.accept)
  const before = await findOpen($, stand, id, of)
  // Also behind an answer, since the writer has to be free to settle a conflict of the landing. A message that was held
  // until they answered is none of those: it asks for the very fix they decided against.
  if (before.open.length === 0) {
    const isHeld = stand.entries.some(({ trigger, agent }) => trigger === 'rounds' && stand.helpers.some((one) => one.name === agent && one.item === id))
    return isAccepted && isHeld ? { why: texts.accepted(id, answer.number), left: null } : free
  }
  if (answer !== null && isOption(answer.answer, texts.another)) return free
  if (answer !== null && !isAccepted) return { why: texts.ownWords(id, answer.number, answer.answer, sayLeft(head, before)), left: null }
  // A yes holds for what the person had before them, so they are asked anew for what was found since.
  const now = isAccepted ? await findOpen($, await letStand($, scope, stand), id, of) : before
  if (now.open.length > 0) return { why: null, left: { item, head, ...now } }
  return { why: isAccepted ? texts.accepted(id, answer.number) : null, left: null }
}

async function readRulings($: EngineInterface, folder: string): Promise<readonly Ruling[]> {
  const { items, unreadable } = await readLines($, rulingsFile(folder), asRuling)
  // A damaged line passes. Without the file the person would be asked what they have answered.
  const shut = unreadable.find(({ line }) => line === null)
  if (shut !== undefined) throw new FileShut(shut)
  return standingRulings(items).map(({ ruling }) => ruling)
}

/** The newest answer to the question that opens with this line. */
const answerTo = (head: string, rulings: readonly Ruling[]): Ruling | null =>
  rulings.findLast(({ question }) => question !== null && isSameQuestion(question, head)) ?? null

/** Whether an answer is this option, also where Claude put the question itself and marked one as recommended. */
const isOption = (answer: string, option: string): boolean => answer.replace(/ \([^)]*\)$/, '').trim() === option

/**
 * The findings that a yes to this question lets stand: those the entry of the question held, of which the question itself
 * showed the person the id, whoever worded it. One that Claude left out of its words was not accepted. A question that no
 * entry held, as one from a release before this, is taken at its words alone.
 */
function coveredBy({ question, number }: Ruling, { ledger }: Pick<Stand, 'ledger'>): readonly string[] {
  // The first line gives the item's title, which can name an entry too.
  const [, ...lines] = (question ?? '').split('\n')
  const shown: readonly string[] = lines.join('\n').match(/\bL-\d+\b/g) ?? []
  const closed = ledger.findIndex((line) => line.event === 'close' && line.how === 'answered' && line.evidence === `ruling ${String(number)}`)
  const about = openEntries(ledger.slice(0, Math.max(0, closed))).find(({ id }) => id === ledger[closed]?.id)?.about
  return about === undefined ? shown : about.filter((id) => shown.includes(id))
}

/** What is open on an item once its last round is over. */
interface Left extends Open {
  readonly item: PlannedItem
  /** The first line of the question about it. */
  readonly head: string
}

/** The findings of these rounds, by what they mean for the question. */
interface Open {
  /** What holds the item back and no writer has had since. */
  readonly open: readonly LedgerEntry[]
  /** How many others there are. */
  readonly rest: number
  /** Those of the others that nobody has weighed yet. */
  readonly unweighed: readonly string[]
}

/** The lines of the question on what is left, each finding in the words of whoever found it. */
function sayLeft(head: string, { open, rest, unweighed }: Open) {
  // A long list is cut at its end.
  const sorted = [...open].sort((one, other) => Number(other.class === 'important') - Number(one.class === 'important'))
  return {
    head,
    lines: sorted.map(({ id, text, harm = text }) => texts.left(asOneLine(harm), id)),
    rest: rest === 0 ? null : texts.rest(rest, unweighed.length),
    unweighed,
  }
}

/** The file a finding names, as its report has it, or `null` where none can be read. */
export async function placeOf($: EngineInterface, { folder, work }: Pick<Stand, 'folder' | 'work'>, { from = '' }: LedgerEntry): Promise<string | null> {
  const [, name = '', round = '', number = ''] = /^(\S+) (\d+) F(\d+)$/.exec(from) ?? []
  if (name === '') return null
  const report = await readJson($, reportFile(folder, name, Number(round)), asReport)
  if (report.kind === 'unreadable') throw new FileShut(report.file)
  if (report.kind === 'missing' || 'unstructured' in report.value) return null
  const path = report.value.findings[Number(number) - 1]?.place.path
  return path === undefined ? null : fromTop(path, work.workspace)
}

/**
 * The file of a place, from the project's root: a finder may give the line with it, or the whole path of the file in the
 * project, in a writer's tree or in the copy a reader has.
 */
function fromTop(path: string, workspace: string): string {
  const file = path
    .replaceAll('\\', '/')
    .replace(/(?::\d+(?:-\d+)?(?::\d+)?|#L\d+(?:-L?\d+)?)$/, '')
    .replace(/^.*\/(?:\.claude\/worktrees\/[^/]+|review\/[a-z]+-\d+\/tree)\//, '')
    .replace(/^\.\//, '')
  // Windows takes a drive and a name in any case, and Git Bash writes the drive as a folder.
  const plain = (one: string): string => one.replace(/^\/([A-Za-z])(?=\/)/, '$1:').toLowerCase()
  const top = `${plain(workspace.replaceAll('\\', '/'))}/`
  return plain(file).startsWith(top) ? file.slice(file.length - (plain(file).length - top.length)) : file
}

/** A finding that holds its item back. `parts` are those not yet begun that build on what a small one is about. */
export interface Holding {
  readonly entry: LedgerEntry
  readonly parts: readonly string[]
}

/** Those of the findings that hold their item back: an important one, as each requirement not met is, and one a part not yet begun builds on. */
export async function findHolding($: EngineInterface, stand: Stand, entries: readonly LedgerEntry[]): Promise<readonly Holding[]> {
  const found: Holding[] = []
  for (const entry of entries) {
    const isImportant = entry.class === 'important'
    const path = isImportant ? null : await placeOf($, stand, entry)
    const parts = path === null ? [] : buildersOn(path, stand)
    if (isImportant || parts.length > 0) found.push({ entry, parts })
  }
  return found
}

/**
 * The findings of these rounds that hold the item back and that no writer has had yet, and how many others there are. A writer
 * had one where the item got it before a round began that this writer has reported. Where an order names it, only that writer
 * did, and one whose order names others had besides only what the item got since it was sent out, by a message. No reader answers for a finding that a writer or whoever tried the result met beside its task, so no reading closes it,
 * and its entry stands open until the item has landed. One that a reader called open again has lost the item, or got it anew.
 */
async function findOpen($: EngineInterface, stand: Stand, id: string, of: Rounds): Promise<Open> {
  const given = givenItems(stand.ledger)
  const writers = stand.helpers
    .filter((one) => one.item === id && one.type === 'orchestra:writer')
    .map((one) => {
      const order = stand.orders.find(({ name }) => name === one.name)
      const reported = stand.log.flatMap((line) =>
        line.kind === 'reported' && line.agent === one.name && typeof line.round === 'number' ? [line.round] : [],
      )
      return {
        begun: Math.max(0, ...reported.map((round) => begunAt(stand.log, one, round))),
        sent: Date.parse(one.dispatchedAt ?? ''),
        named: (order === undefined ? null : readFacts(order.text, order.name))?.findings ?? [],
      }
    })
  const wasHad = (entry: LedgerEntry): boolean => {
    const since = Date.parse(given.get(entry.id)?.at ?? entry.at)
    const isNamed = writers.some(({ named }) => named.includes(entry.id))
    const isHis = ({ named, sent }: (typeof writers)[number]): boolean =>
      isNamed ? named.includes(entry.id) : named.length === 0 || since >= sent
    return entry.item === id && writers.some((one) => isHis(one) && since < one.begun)
  }
  const all = findingsOn(id, stand)
  const fresh = all.filter((entry) => !wasHad(entry))
  const holding = (await findHolding($, stand, fresh)).map(({ entry }) => entry)
  const isOf = (entry: LedgerEntry): boolean => roundsOf(entry, stand.helpers, stand.plan) === of
  const unweighed = fresh.filter((entry) => entry.class === undefined && !holding.includes(entry)).map((entry) => entry.id)
  return { open: holding.filter(isOf), rest: all.length - holding.length, unweighed }
}

/**
 * Asks whether another round begins. The first call that is held back for it has Claude put the question, and so has each
 * other one, since Claude has read none of it by then. Only a call that was held back before for the same findings opens the
 * program's own dialog.
 */
async function askPerson($: EngineInterface, scope: Scope, stand: Stand, { item, head, ...left }: Left, given: string): Promise<string | null> {
  const { id } = item
  const said = sayLeft(head, left)
  const { lines, rest: others } = said
  const about = left.open.map((entry) => entry.id)
  const waiting = matchQuestion(stand.entries, head)
  // With other findings it is another question, which Claude has not read yet.
  const calls = JSON.stringify(waiting?.about) === JSON.stringify(about) ? (waiting?.calls ?? []) : []
  // Claude is told to weigh these first and to call again, which is then no call that asked nobody.
  const call = left.unweighed.length === 0 ? given : `${given} before ${left.unweighed.join(', ')} had a class`
  const note = async (entry: string): Promise<void> => {
    if (calls.includes(call)) return
    const written = await changeEntry($, scope, entry, { about, calls: [...calls, call] }, stand.work.name)
    if (written?.kind !== 'written') throw new Error('what the question is about could not be written down')
  }
  if (waiting !== null) await note(waiting.id)
  // It has a note once somebody tried to put it, as while the person is away.
  if (waiting?.askedAt !== undefined || waiting?.note !== undefined) return texts.unanswered(id, waiting.id, said)
  if (waiting !== null && !calls.includes(call)) return texts.toWord(id, waiting.id, said)
  const behind = [...(others === null ? [] : [others]), texts.means]
  const [above, below] = [`${head}\n${texts.still}\n`, `\n${behind.join('\n')}`]
  const whole = `${above}${lines.join('\n')}${below}`
  const options = [texts.another, texts.accept]
  // Claude says each finding in plain words. Where it makes the call again and has not asked, the text of the program stands.
  if (waiting === null) {
    const held = await holdForPerson($, scope, { question: head, options, recommended: null, note: null })
    if (held?.kind === 'opened') {
      await note(held.id)
      return texts.toWord(id, held.id, said)
    }
  }
  const asked = await askInParts($, { above, entries: lines, below, options, no: texts.later })
  const question = { question: whole, options, recommended: null, note: null }
  const words = asked.kind === 'answered' && asked.words !== texts.later ? asked.words.trim() : ''
  // Words from before the last part are no answer to the question, so no ruling holds them, and it stays open.
  if (words === '') {
    // One that never opened, as while the person is away, is put to them later.
    const kept = asked.kind === 'notOpened' ? await holdForPerson($, scope, { ...question, note: lines.join('\n') }) : await leaveUnanswered($, scope, question)
    const unanswered = texts.unanswered(id, kept?.kind === 'opened' ? kept.id : null, said)
    return asked.kind === 'early' && asked.words !== '' ? `${texts.early(asked.words)} ${unanswered}` : unanswered
  }
  const recorded = await recordRulings($, scope, [asDialogRuling({ ...question, answer: words })])
  if (recorded?.kind !== 'recorded') {
    return texts.unrecorded(id, endUnwritten(recorded ?? { kind: 'stopped' })?.text ?? '')
  }
  const [number = 0] = recorded.numbers
  if (waiting !== null) await closeByRuling($, scope, [{ id: waiting.id, ruling: number }])
  if (isOption(words, texts.another)) return null
  if (!isOption(words, texts.accept)) return texts.ownWords(id, number, words, said)
  await noteStanding($, scope, stand, left.open.map((entry) => ({ entry, number })))
  return texts.accepted(id, number)
}

/**
 * Closes each question on another round that nobody needs an answer to any more: none of what it is about is open and holds
 * the item back, the item has had a round since, or it is `anew`, the one that is built from the start. The person would be
 * asked about what is gone, or the end would leave it to them.
 */
async function dropStale($: EngineInterface, scope: Scope, stand: Stand, anew: string | null = null): Promise<void> {
  const close: { readonly id: string; readonly how: string; readonly evidence: string }[] = []
  for (const { id, text } of stand.entries.filter(isForPerson)) {
    const item = stand.plan.items?.find((one) => text.includes(texts.mended(one.id)))
    if (item === undefined) continue
    const of = allRounds.find((one) => isSameQuestion(text, headOf(stand, item, one)))
    if (item.id === anew || of === undefined || (await findOpen($, stand, item.id, of)).open.length === 0) close.push({ id, how: 'moot', evidence: texts.stale })
  }
  if (close.length > 0) await enter($, scope, { close }, stand.work.name)
}

/** The first line of the question on these rounds, as it would be asked now. */
const headOf = (stand: Stand, { id, title }: PlannedItem, of: Rounds): string => texts.asks(id, title, countRounds(id, stand, of), of === 'whole')

/**
 * Notes on each finding that the person lets stand by the answer "Accept what is left" that they hold it, with the ruling,
 * whoever put the question to them: each that the question named, unless it was taken up again since the answer. It gives
 * the work as it stands then.
 */
export async function letStand($: EngineInterface, scope: Scope, stand: Stand): Promise<Stand> {
  const mended = (stand.plan.items ?? []).flatMap((item) => allRounds.map((of) => ({ item, of, rounds: countRounds(item.id, stand, of) })))
  if (mended.every(({ rounds }) => rounds === 0)) return stand
  await dropStale($, scope, stand)
  const rulings = await readRulings($, stand.folder)
  const stays = mended.flatMap(({ item, of, rounds }) =>
    Array.from({ length: rounds }, (_, index) => answerTo(texts.asks(item.id, item.title, index + 1, of === 'whole'), rulings)).flatMap(
      (ruling) => {
        if (ruling === null || !isOption(ruling.answer, texts.accept)) return []
        const isSince = (at: string): boolean => Date.parse(at) > Date.parse(ruling.at)
        const covered = coveredBy(ruling, stand)
        return findingsOn(item.id, stand)
          .filter(({ id }) => covered.includes(id))
          .filter(({ id }) => !stand.ledger.some((line) => line.id === id && isSince(line.at)))
          .map((entry) => ({ entry, number: ruling.number }))
      },
    ),
  )
  if (stays.length === 0) return stand
  await noteStanding($, scope, stand, stays)
  return readStand($, stand.folder)
}

async function noteStanding(
  $: EngineInterface,
  scope: Scope,
  stand: Stand,
  stays: readonly { readonly entry: LedgerEntry; readonly number: number }[],
): Promise<void> {
  const change = stays.map(({ entry: { id }, number }) => ({ id, fields: { holder: 'person', ruling: number, item: null } }))
  const written = await enter($, scope, { change }, stand.work.name)
  if (written?.kind !== 'entered') throw new Error('what the person lets stand could not be written down')
}
