// The last round of fixes, after which only the person grants another.
import type { EngineInterface } from 'claude-code'
import { begunAt, buildersOn, countRounds, findingsOn, type Rounds, roundsOf } from '../core/covered.ts'
import { isWriter } from '../core/jobs.ts'
import { asOneLine, readFacts } from '../core/order.ts'
import { reportFile, rulingsFile, workFile } from '../core/paths.ts'
import { isSameQuestion, matchQuestion } from '../core/questions.ts'
import { asReport, asRuling, asWork, type LedgerEntry, type PlannedItem, type Ruling } from '../core/records.ts'
import { standingRulings } from '../core/sources.ts'
import type { BriefRefusal, DispatchHold, Scope } from '../core/types.ts'
import { readSettings } from '../io/config.ts'
import { findLiveSession } from '../io/holder.ts'
import { asDialogRuling } from '../io/kept-answers.ts'
import { closeByRuling, holdForPerson, leaveUnanswered } from '../io/questions.ts'
import { enter, givenItems } from '../io/ledger.ts'
import { askWhole } from '../io/long-question.ts'
import { FileShut, readStand, type Stand } from '../io/readings.ts'
import { recordRulings } from '../io/rulings.ts'
import { inTurn, readJson, readLines } from '../io/store.ts'
import { orderOf } from '../io/week-held.ts'
import { endUnwritten, nameFile } from '../io/work.ts'
import { coveredTexts as texts } from '../text/covered.ts'

export function fixRefusal($: EngineInterface): BriefRefusal {
  return {
    name: 'fix rounds',
    // Only the person's answer grants another round.
    isPassable: false,
    ask: ({ job, item, folder, scope }) => (isWriter(job) ? whyNoFix($, scope, folder, item.id) : Promise.resolve(null)),
  }
}

/** The same, for the message that would start a writer on another fix, and once more for the start of one. */
export function roundsHold($: EngineInterface): DispatchHold {
  return {
    name: 'fix rounds',
    ask: async (scope, agent) => {
      const live = agent === '' ? null : await findLiveSession($, scope)
      const order = live === null ? null : await orderOf($, live, agent)
      if (live === null || order === null || order.item === null || !isWriter(order.job)) return null
      const sentence = await whyNoFix($, scope, live.folder, order.item)
      return sentence === null ? null : { trigger: 'rounds', sentence }
    },
  }
}

/**
 * Why no further fix begins on an item, or `null`. The person is asked once for each item and round, whichever way the fix
 * would begin, and their answer is found again in the record. A question that waits for them is not put a second time.
 */
function whyNoFix($: EngineInterface, scope: Scope, folder: string, id: string): Promise<string | null> {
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
      for (const of of allRounds) {
        const { why, left } = await judgeRounds($, scope, stand, item, of)
        const said = left === null ? why : await askPerson($, scope, stand, left)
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
  const answer = answerTo(texts.asks(id, title, rounds, of === 'whole'), await readRulings($, stand.folder))
  const isAccepted = answer !== null && isOption(answer.answer, texts.accept)
  const before = await findOpen($, stand, id, of)
  // Also behind an answer, since the writer has to be free to settle a conflict of the landing. A message that was held
  // until they answered is none of those: it asks for the very fix they decided against.
  if (before.open.length === 0) {
    const isHeld = stand.entries.some(({ trigger, agent }) => trigger === 'rounds' && stand.helpers.some((one) => one.name === agent && one.item === id))
    return isAccepted && isHeld ? { why: wordOn(id, answer), left: null } : free
  }
  if (answer !== null && !isAccepted) return { why: wordOn(id, answer), left: null }
  // A yes holds for what the person had before them, so they are asked anew for what was found since.
  const { open, rest } = isAccepted ? await findOpen($, await letStand($, scope, stand), id, of) : before
  if (open.length > 0) return { why: null, left: { item, of, rounds, open, rest } }
  return { why: isAccepted ? wordOn(id, answer) : null, left: null }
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

/** The findings a question names, each by its id at the end of its line, whoever worded it. */
const namedIn = (question: string): readonly string[] => [...question.matchAll(/^- .*\((L-\d+)\)$/gm)].map(([, id = '']) => id)

/** What an answer means for the next fix. */
function wordOn(id: string, { answer, number }: Pick<Ruling, 'answer' | 'number'>): string | null {
  if (isOption(answer, texts.another)) return null
  return isOption(answer, texts.accept) ? texts.accepted(id, number) : texts.ownWords(id, number, answer)
}

/** What is open on an item once its last round is over. */
interface Left {
  readonly item: PlannedItem
  readonly of: Rounds
  readonly rounds: number
  /** What holds the item back and no writer has had since. */
  readonly open: readonly LedgerEntry[]
  /** How many others there are. */
  readonly rest: number
}

/** The file a finding names, as its report has it, or `null` where none can be read. */
export async function placeOf($: EngineInterface, folder: string, { from = '' }: LedgerEntry): Promise<string | null> {
  const [, name = '', round = '', number = ''] = /^(\S+) (\d+) F(\d+)$/.exec(from) ?? []
  if (name === '') return null
  const report = await readJson($, reportFile(folder, name, Number(round)), asReport)
  if (report.kind === 'unreadable') throw new FileShut(report.file)
  if (report.kind === 'missing' || 'unstructured' in report.value) return null
  return report.value.findings[Number(number) - 1]?.place.path.replaceAll('\\', '/').replace(/^\.\//, '') ?? null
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
    const path = isImportant ? null : await placeOf($, stand.folder, entry)
    const parts = path === null ? [] : buildersOn(path, stand)
    if (isImportant || parts.length > 0) found.push({ entry, parts })
  }
  return found
}

/**
 * The findings of these rounds that hold the item back and that no writer has had yet, and how many others there are. A writer
 * had one where the item got it before a round began that this writer has reported. Where an order names it, only that writer
 * did. No reader answers for a finding that a writer or whoever tried the result met beside its task, so no reading closes it,
 * and its entry stands open until the item has landed. One that a reader called open again has lost the item, or got it anew.
 */
async function findOpen($: EngineInterface, stand: Stand, id: string, of: Rounds): Promise<Pick<Left, 'open' | 'rest'>> {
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
        named: (order === undefined ? null : readFacts(order.text, order.name))?.findings ?? [],
      }
    })
  const wasHad = (entry: LedgerEntry): boolean => {
    const ordered = writers.filter(({ named }) => named.includes(entry.id))
    const since = Date.parse(given.get(entry.id)?.at ?? entry.at)
    return entry.item === id && (ordered.length === 0 ? writers : ordered).some(({ begun }) => since < begun)
  }
  const all = findingsOn(id, stand)
  const holding = (await findHolding($, stand, all.filter((entry) => !wasHad(entry)))).map(({ entry }) => entry)
  const isOf = (entry: LedgerEntry): boolean => roundsOf(id, entry, stand.helpers) === of
  return { open: holding.filter(isOf), rest: all.length - holding.length }
}

async function askPerson($: EngineInterface, scope: Scope, stand: Stand, { item, of, rounds, open, rest }: Left): Promise<string | null> {
  const { id, title } = item
  const head = texts.asks(id, title, rounds, of === 'whole')
  const waiting = matchQuestion(stand.entries, head)
  // It has a note once somebody tried to put it, as while the person is away.
  if (waiting?.askedAt !== undefined || waiting?.note !== undefined) return texts.unanswered(id, waiting.id)
  // A long list is cut at its end.
  const sorted = [...open].sort((one, other) => Number(other.class === 'important') - Number(one.class === 'important'))
  const lines = sorted.map(({ id: name, text, harm = text }) => texts.left(asOneLine(harm), name))
  const others = rest === 0 ? null : texts.rest(rest)
  const behind = [...(others === null ? [] : [others]), texts.means]
  const whole = [head, texts.still, ...lines, ...behind].join('\n')
  const short = (shown: number): string =>
    [head, texts.still, ...lines.slice(0, shown), texts.above(lines.length - shown), ...behind].join('\n')
  const options = [texts.another, texts.accept]
  // Claude says each finding in plain words. Where it makes the call again and has not asked, the text of the program stands.
  if (waiting === null) {
    const held = await holdForPerson($, scope, { question: head, options, recommended: null, note: null })
    if (held?.kind === 'opened') return texts.toWord(id, held.id, { head, lines, rest: others })
  }
  const asked = await askWhole($, { whole, list: lines.join('\n'), count: lines.length, short }, options)
  const question = { question: whole, options, recommended: null, note: null }
  const words = asked.kind === 'answered' ? asked.words.trim() : ''
  if (words === '') {
    // One that never opened, as while the person is away, is put to them later.
    const kept = asked.kind === 'notOpened' ? await holdForPerson($, scope, { ...question, note: lines.join('\n') }) : await leaveUnanswered($, scope, question)
    return texts.unanswered(id, kept?.kind === 'opened' ? kept.id : null)
  }
  const recorded = await recordRulings($, scope, [asDialogRuling({ ...question, answer: words })])
  if (recorded?.kind !== 'recorded') {
    return texts.unrecorded(id, endUnwritten(recorded ?? { kind: 'stopped' })?.text ?? '')
  }
  const [number = 0] = recorded.numbers
  if (waiting !== null) await closeByRuling($, scope, [{ id: waiting.id, ruling: number }])
  if (isOption(words, texts.accept)) await noteStanding($, scope, stand, open.map((entry) => ({ entry, number })))
  return wordOn(id, { answer: words, number })
}

/**
 * Notes on each finding that the person lets stand by the answer "Accept what is left" that they hold it, with the ruling,
 * whoever put the question to them: each that the question named, unless it was taken up again since the answer. It gives
 * the work as it stands then.
 */
export async function letStand($: EngineInterface, scope: Scope, stand: Stand): Promise<Stand> {
  const mended = (stand.plan.items ?? []).flatMap((item) => allRounds.map((of) => ({ item, of, rounds: countRounds(item.id, stand, of) })))
  if (mended.every(({ rounds }) => rounds === 0)) return stand
  const rulings = await readRulings($, stand.folder)
  const stays = mended.flatMap(({ item, of, rounds }) =>
    Array.from({ length: rounds }, (_, index) => answerTo(texts.asks(item.id, item.title, index + 1, of === 'whole'), rulings)).flatMap(
      (ruling) => {
        if (ruling === null || !isOption(ruling.answer, texts.accept)) return []
        const isSince = (at: string): boolean => Date.parse(at) > Date.parse(ruling.at)
        return findingsOn(item.id, stand)
          .filter(({ id }) => namedIn(ruling.question ?? '').includes(id))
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
