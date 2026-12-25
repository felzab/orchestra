// Prints the plan: its items, the state of each requirement, and what the plan leaves out. `status` prints the first two,
// and `end` asks for the last.
import type { EngineInterface } from 'claude-code'
import { findOpenSession } from '../core/holder.ts'
import { findSteps } from '../core/due.ts'
import { readFacts } from '../core/order.ts'
import {
  agentsFolder,
  amendmentsFile,
  ledgerFolder,
  logFolder,
  planFile,
  requestFile,
  rulingsFile,
  workFile,
  workFolder,
} from '../core/paths.ts'
import { findGaps } from '../core/plan-gaps.ts'
import { isStage } from '../core/readers.ts'
import {
  type Amendment,
  asAmendment,
  asHelper,
  asLedgerLine,
  asLogLine,
  asPlan,
  asRuling,
  asWork,
  type Plan,
  type PlannedItem,
  type Ruling,
  type Work,
} from '../core/records.ts'
import { type TableRow, tableOf } from '../core/requirement-table.ts'
import { savingsDue, unanswered } from '../core/savings.ts'
import type { Call, Found, Gathered, Operation, Outcome, Scope, Section } from '../core/types.ts'
import { findWaste } from '../core/waste.ts'
import { readDue } from '../events/due.ts'
import { readOrders } from '../io/agents.ts'
import { look, readHeld } from '../io/holder.ts'
import { readOpen } from '../io/ledger.ts'
import { logLine } from '../io/log.ts'
import { readEntries, readJson, readLines } from '../io/store.ts'
import { endUnreadable, nameFile, step } from '../io/work.ts'
import { gapLines } from '../text/plan-gaps.ts'
import { planReadingTexts } from '../text/plan-reading.ts'
import { planShowByHand, planShowStep, planShowTexts } from '../text/plan-show.ts'
import { savingsTexts } from '../text/savings.ts'
import { tableTexts } from '../text/requirement-table.ts'
import { statusTexts } from '../text/status.ts'
import { requirementsReader } from './brief-requirements.ts'
import { giveReading, savingsReader } from './brief-savings.ts'
import { readSentences } from './plan.ts'
import { isShort } from './sections.ts'

export function planShow($: EngineInterface): Operation {
  return {
    name: 'plan-show',
    summary: 'Prints the plan with the state of each requirement and what it leaves out',
    input: {
      type: 'object',
      properties: {},
      additionalProperties: false,
    },
    callers: ['coordinator'],
    changes: 'nothing',
    handler: (call) => runPlanShow($, call),
    byHand: planShowByHand,
  }
}

const noPlan: Plan = { format: 1, sessions: [] }

async function runPlanShow($: EngineInterface, call: Call): Promise<Outcome> {
  const found = await readStanding($, call)
  if (found.kind === 'unreadable') return endUnreadable(found.file)
  if (found.kind === 'missing') return { kind: 'failed', text: statusTexts.noWork }
  const { folder, work, plan } = found.value
  const judged = await judgePlan($, folder, work, plan)
  const gaps = await step(planShowStep, () => nameGaps($, folder, judged, true))
  const readings = await lookForReadings($, call, { folder, work, plan, hasGaps: gaps.length > 0 })
  const parts = [
    describePlan(plan, judged.rows, 'all'),
    gaps.length === 0 ? [planShowTexts.noGaps] : [planShowTexts.gapsHeading, ...gaps.map((line) => `- ${line}`)],
    ...readings.map((one) => [one]),
  ]
  const text = parts
    .filter((lines) => lines.length > 0)
    .map((lines) => lines.join('\n'))
    .join('\n\n')
  return { kind: gaps.length === 0 ? 'ran' : 'failed', text }
}

/**
 * Each sign that the session takes more than it needs, a sentence each, what a reader proposed that nobody answered, and
 * where the plan is due to be read, the call that sends its reader out: the one of the requirements first, and once
 * nothing waits for that one, the one who looks for savings.
 * What the look found is noted in the log. Where the log, the ledger, a record or an order cannot be read, that file alone is named,
 * since what was noted or read already is then not known.
 */
async function lookForReadings(
  $: EngineInterface,
  call: Call,
  { folder, work, plan, hasGaps }: { readonly folder: string; readonly work: Work; readonly plan: Plan; readonly hasGaps: boolean },
): Promise<readonly string[]> {
  const session = findOpenSession(work)
  // Another conversation can neither send the reader out nor note that it was asked for.
  if (session === null || (await look($, call)).kind !== 'holds') return []
  const [agents, orders, log, ledger] = await Promise.all([
    readEntries($, agentsFolder(folder), asHelper),
    readOrders($, folder),
    readLines($, logFolder(folder), asLogLine),
    readOpen($, call, work.name),
  ])
  // The gaps name the ledger already. A single line that is broken stays so, and costs itself alone.
  const shut = [agents, orders, log].flatMap(({ unreadable }) => unreadable)
  const named = shut.map(nameFile)
  if ([...shut, ...ledger.unreadable].some(({ line }) => line === null)) return named
  const helpers = agents.items.map(({ value }) => value)
  const read = orders.items.flatMap(({ name, text }) => {
    const facts = readFacts(text, name)
    return facts === null ? [] : [{ ...facts, name }]
  })
  const facts = { work, session, plan, helpers, orders: read, log: log.items }
  const signs = findWaste(facts)
  for (const { sign, job, parts } of signs) await logLine($, call, 'waste', { sign, job, parts }, work.name)
  const proposed = unanswered(ledger.items).map(({ id }) => id)
  const said = [...named, ...signs.flatMap(({ sentence }) => sentence ?? [])]
  if (proposed.length > 0) said.push(savingsTexts.unanswered(proposed))
  const at = { folder, work, session }
  // At every other level nothing is to be read before the first agent builds.
  const { reading } = session.way === 'thorough' ? findSteps({ ...(await readDue($, call, { ...at, work: work.name, kind: work.kind })), isWeekHeld: false }) : { reading: null }
  if (reading !== null) {
    if (session.stoppedAt !== null) return said
    if (!reading.isOrderDue) return [...said, ...(reading.sentence === null ? [] : [reading.sentence])]
    const given = await giveReading($, call, at, orders.items, helpers, requirementsReader($, session))
    return [...said, hasGaps ? `${planReadingTexts.gapsFirst} ${given}` : given]
  }
  const due = savingsDue(facts)
  if (due !== null && !due.isNoted) await logLine($, call, 'savings', { why: due.why, agents: due.agents }, work.name)
  // Nothing starts while the person's stop stands, and the reading is still due after it.
  if (due === null || due.sentence === null || session.stoppedAt !== null) return said
  const given = await giveReading($, call, at, orders.items, helpers, savingsReader($, session))
  return [...said, due.why === 'typed' ? `${given}\n\n${savingsTexts.typedForIt}` : given]
}

/** What `status` prints of the plan. A file that cannot be read is named by the health block. */
export function tableSection($: EngineInterface): Section {
  return {
    name: 'requirement table',
    lines: async (call) => {
      const found = await readStanding($, call)
      if (found.kind !== 'found') return []
      const { folder, work, plan } = found.value
      return describePlan(plan, await readTable($, folder, work, plan), call.caller === 'coordinator' ? 'due' : isShort(call) ? 'short' : 'plain')
    },
  }
}

/** The plan of the work this folder names, whichever conversation works there. */
async function readStanding(
  $: EngineInterface,
  scope: Scope,
): Promise<Found<{ readonly folder: string; readonly work: Work; readonly plan: Plan }>> {
  const held = await readHeld($, scope)
  if (held.kind !== 'found') return held
  const folder = workFolder(scope.place.roots, held.value.work)
  const work = await readJson($, workFile(folder), asWork)
  if (work.kind !== 'found') return work
  if (work.value.end !== null || work.value.workspace !== scope.place.workspace) return { kind: 'missing' }
  const plan = await readJson($, planFile(folder), asPlan)
  if (plan.kind === 'unreadable') return plan
  return { kind: 'found', value: { folder, work: work.value, plan: plan.kind === 'found' ? plan.value : noPlan } }
}

/** The plan with the state of each requirement, and the two files beside it that a state is judged by. */
interface Judged {
  readonly plan: Plan
  readonly work: Work
  readonly rows: readonly TableRow[]
  readonly amendments: Gathered<Amendment>
  readonly rulings: Gathered<Ruling>
}

/** `plan` is `null` where the work has none. */
export async function judgePlan(
  $: EngineInterface,
  folder: string,
  work: Work,
  plan: Plan | null,
): Promise<Judged> {
  const [amendments, rulings] = await Promise.all([
    readLines($, amendmentsFile(folder), asAmendment),
    readLines($, rulingsFile(folder), asRuling),
  ])
  const facts = { plan: plan ?? noPlan, work }
  return { ...facts, rows: tableOf({ ...facts, amendments: amendments.items, rulings: rulings.items }), amendments, rulings }
}

/** Each requirement of the plan with its state. A file that cannot be read is named by whoever asks for the gaps. */
export async function readTable(
  $: EngineInterface,
  folder: string,
  work: Work,
  plan: Plan,
): Promise<readonly TableRow[]> {
  return (await judgePlan($, folder, work, plan)).rows
}

/**
 * The items of work and the requirements, a line each. With `due` only the requirements that need something have one. With `plain`,
 * for the person who typed the command, `describePlainly` gives the requirements, and no line has an id or a commit. `short`
 * is the same with the number of the requirements alone.
 */
function describePlan(plan: Plan, rows: readonly TableRow[], which: 'all' | 'due' | 'plain' | 'short'): readonly string[] {
  const items = (plan.items ?? []).filter((item) => !isStage(item))
  const isPlain = which === 'plain' || which === 'short'
  // Of an item whose requirements were all left out or passed on nothing is to be done, and nobody did it. By these states
  // `hasNothingLeft` in `mod/core/ready.ts` judges too.
  const progressOf = (item: PlannedItem): 'done' | 'open' | 'empty' => {
    const held = rows.filter(({ requirement }) => item.requirements.includes(requirement.id))
    const own = held.filter(({ state }) => state !== 'dropped' && state !== 'amended' && state !== 'carried')
    if (own.length === 0) return held.length === 0 ? 'open' : 'empty'
    return own.every(({ state }) => state === 'proven') ? 'done' : 'open'
  }
  return [
    ...(items.length === 0 ? [] : [statusTexts.itemsHeading]),
    ...items.map((item) => statusTexts.item(item, progressOf(item), isPlain)),
    ...(isPlain
      ? describePlainly(plan, rows).slice(0, which === 'short' ? 1 : undefined)
      : [
          ...(rows.length === 0 ? [] : [tableTexts.counts(countStates(rows))]),
          ...rows.filter(({ isDue }) => which === 'all' || isDue).map(tableTexts.row),
        ]),
  ]
}

const countStates = (rows: readonly TableRow[]) =>
  [...new Set(rows.map(({ state }) => state))].map(
    (state) => [state, rows.filter((row) => row.state === state).length] as const,
  )

/** Up to so many requirements of later sessions have a line each. */
const mostLater = 5

/**
 * How many requirements are in each state, and a line for each that does not hold yet. Those of a session still to come are
 * told as such, and where they are many each such session has one line.
 */
function describePlainly({ sessions }: Plan, rows: readonly TableRow[]): readonly string[] {
  if (rows.length === 0) return []
  const later = rows.filter(({ isAhead }) => isAhead)
  const own = rows.filter(({ isAhead }) => !isAhead)
  const names = [...new Set(later.map(({ session }) => session ?? ''))]
  return [
    statusTexts.plainCounts(countStates(own), later.length),
    ...own
      .filter(({ state }) => state === 'open' || state === 'built')
      .map(({ requirement, state }) => statusTexts.unmet(requirement, state)),
    ...names.flatMap((name) => {
      const its = later.filter(({ session }) => session === name)
      return later.length > mostLater
        ? [statusTexts.laterInOne(name, its.length, sessions.find((one) => one.name === name)?.builds ?? null)]
        : its.map(({ requirement }) => statusTexts.later(requirement, name))
    }),
  ]
}

/**
 * What the plan leaves out, a sentence each, with each file that may hold a wish nobody has read. With `isShown` also the
 * answers no requirement cites and the marks nobody said: `end` asks without them, since the answer by which the person
 * approves the plan would bar it, and a mark is of use only before the readers go out.
 */
export async function nameGaps(
  $: EngineInterface,
  folder: string,
  judged: Judged,
  isShown = false,
): Promise<readonly string[]> {
  const { rulings, amendments } = judged
  const [sentences, ledger] = await Promise.all([
    readSentences($, folder),
    readLines($, ledgerFolder(folder), asLedgerLine),
  ])
  const request = sentences.isMissing ? planShowTexts.noRequest(requestFile(folder)) : sentences.shut
  const gaps = findGaps({
    ...judged,
    sentences: sentences.known,
    ledger: ledger.items,
    rulings: rulings.items,
    amendments: amendments.items,
  })
  const shut = [...rulings.unreadable, ...amendments.unreadable, ...ledger.unreadable].map(nameFile)
  return [...gapLines(isShown ? gaps : { ...gaps, answers: [], unsaid: [] }), ...(request === null ? [] : [request]), ...shut]
}
