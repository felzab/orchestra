// The order of a fresh reader who looks for what the plan could save, written by the program whole, and how the program
// gives out any reader of the plan whom no item is about.
import type { EngineInterface } from 'claude-code'
import { isDeclared } from '../core/declared.ts'
import { StepFailed } from '../core/fault.ts'
import { isUnderWay } from '../core/forecast.ts'
import { type Job, jobs } from '../core/jobs.ts'
import { saidIn } from '../core/likely.ts'
import { isPlanning } from '../core/names.ts'
import { asOneLine, readFacts } from '../core/order.ts'
import { agentsFolder, ledgerFolder, logFolder, planFile, rulingsFile, workFile } from '../core/paths.ts'
import { hasNothingLeft, isElsewhere } from '../core/ready.ts'
import {
  asHelper,
  asLedgerLine,
  asLogLine,
  asPlan,
  asRuling,
  asWork,
  type Helper,
  isOfKind,
  type LogLine,
  openEntries,
  type Plan,
  type PlannedItem,
  type PlannedRequirement,
  type Session,
  type Work,
} from '../core/records.ts'
import { isSavingsOrder, openParts, partsOfSession, proposalsIn, savingsChecklist, savingsItem, savingsReaders } from '../core/savings.ts'
import { timeAt } from '../core/time.ts'
import type { BriefPart, Call, OrderFacts } from '../core/types.ts'
import { checkRuns, isAlike, middle, minutesOf, sessionBefore, usesOf } from '../core/waste.ts'
import { type Filed, readOrders } from '../io/agents.ts'
import { appliesRule } from '../io/checklists.ts'
import { historyOf } from '../io/history.ts'
import { type Outlook, readOutlook } from '../io/likely.ts'
import { readEntries, readJson, readLines, removeFile } from '../io/store.ts'
import { readStand } from '../io/week-held.ts'
import { endUnwritten, step } from '../io/work.ts'
import { briefTexts } from '../text/brief.ts'
import { savingsOrder as texts, savingsSteps, savingsTexts } from '../text/savings.ts'
import { lessonsPart } from './brief-lessons.ts'
import { once, writeBrief } from './brief.ts'

const job: Job = 'read-plan'

/** Claude Code's own limit where the person set none: https://code.claude.com/docs/en/env-vars */
const mostAtOnce = 64

export function savingsPart($: EngineInterface): BriefPart {
  return {
    name: 'savings',
    applies: ({ job: asked, input }) =>
      asked === job && Array.isArray(input.checklists) && isSavingsOrder(input.checklists.map((name) => `/${String(name)}.md`)),
    text: (facts) => describe($, facts),
  }
}

/** A reader of the plan whose order is about no item of it. */
export interface PlanReader {
  /** What stands in the order in place of an item's id and title. */
  readonly item: Pick<PlannedItem, 'id' | 'title'>
  readonly checklists: readonly string[]
  /** What the reader reads. */
  readonly part: BriefPart
  /** What stands before the call: of a new order, and of one that nobody made the call for. */
  readonly goesOut: string
  readonly waits: string
  /** The step in which the order is written, as a fault names it. */
  readonly step: string
}

export function savingsReader($: EngineInterface, session: Session): PlanReader {
  return {
    item: { id: savingsItem(session.name), title: texts.title },
    ...{ checklists: [savingsChecklist], part: savingsPart($), step: savingsSteps.writeOrder },
    ...{ goesOut: savingsTexts.goesOut, waits: savingsTexts.waits },
  }
}

/**
 * Writes the order of the reader who is due and gives the call that sends them out. One that stands and that nobody made the
 * call for is written anew under its own name, since what it holds ages. `orders` and `helpers` are those of the work.
 */
export async function giveReading(
  $: EngineInterface,
  call: Call,
  { folder, work, session }: { readonly folder: string; readonly work: Work; readonly session: Session },
  orders: readonly Filed[],
  helpers: readonly Helper[],
  reader: PlanReader,
): Promise<string> {
  const item: PlannedItem = { ...reader.item, paths: [], requirements: [], premises: [] }
  const waiting = orders.find(
    ({ name, text }) => readFacts(text, name)?.item === item.id && !helpers.some((one) => one.name === name),
  )
  const facts = {
    ...{ item, job, session, input: { checklists: reader.checklists }, folder, scope: call },
    isPlanSession: isPlanning(work, session.name),
    history: once(() => historyOf($, call.place.workspace)),
    orders: () => Promise.resolve({ items: orders, unreadable: [] }),
  }
  const outcome = await step(reader.step, async () => {
    // With it gone its name is the next free one again.
    const kept = waiting === undefined ? null : endUnwritten(await removeFile($, call, waiting.path))
    if (kept !== null) return kept
    return writeBrief(
      $,
      call,
      { kind: 'read', facts, told: [], held: work.name, job, work, requirements: [], earlier: null, handedOn: [] },
      { parts: [reader.part, lessonsPart($)], refusals: [], rules: [appliesRule($)] },
    )
  })
  if (outcome.kind === 'refused') return outcome.refusal.reason
  if (outcome.kind !== 'ran') return outcome.text
  return `${waiting === undefined ? reader.goesOut : reader.waits}\n\n${outcome.text}`
}

/** What the reader reads: the open parts whole, the forecast, the runs nobody planned, and what was proposed before. */
async function describe($: EngineInterface, { session, folder, scope }: OrderFacts): Promise<string> {
  const [record, planned, agents, log, orders, ledger, rulings, week, limit] = await Promise.all([
    readJson($, workFile(folder), asWork),
    readJson($, planFile(folder), asPlan),
    readEntries($, agentsFolder(folder), asHelper),
    readLines($, logFolder(folder), asLogLine),
    readOrders($, folder),
    readLines($, ledgerFolder(folder), asLedgerLine),
    readLines($, rulingsFile(folder), asRuling),
    readStand($, scope),
    $.env.get('CLAUDE_CODE_MAX_CONCURRENT_SUBAGENTS'),
  ])
  if (record.kind !== 'found' || planned.kind !== 'found') throw new StepFailed(savingsSteps.readPlan, new Error('not read'))
  const [work, plan] = [record.value, planned.value]
  const helpers = agents.items.map(({ value }) => value)
  const sent = { work, session, helpers, log: log.items }
  const open = openParts(plan, sent)
  const others = partsOfSession(plan, work.kind, session.name).filter((one) => !open.includes(one) && !hasNothingLeft(one, plan, [session.name]))
  const namesOf = (some: readonly PlannedItem[]): readonly string[] =>
    some.length === 0 ? [] : [some.map(({ id, title }) => `${id} ${asOneLine(title)}`).join(', ')]
  const finished = namesOf(others.filter(({ landed }) => landed === undefined))
  const driven = (plan.requirements ?? [])
    .filter((one) => one.kind === 'driven' && !isElsewhere(one, [session.name]) && !isShown(one))
    .map(({ id }) => id)
    .filter((id) => open.some(({ requirements }) => requirements.includes(id)))

  const held = orders.items.map(({ name, text }) => ({ name, checklists: readFacts(text, name)?.checklists ?? [] }))
  const earlier = sessionBefore(work, session)
  const readers = [...(earlier === null ? [] : [earlier]), session].flatMap((one) => savingsReaders({ session: one, helpers, orders: held }))
  /** The person's own words, where a ruling closed it. */
  const answerOf = ({ how, evidence }: { readonly how: string; readonly evidence: string }): string | null => {
    if (how !== 'answered' && how !== 'ruled') return null
    const [, number] = /\bruling ([1-9]\d*)\b/i.exec(evidence) ?? []
    const answer = rulings.items.find((one) => one.number === Number(number))?.answer
    return answer === undefined ? null : asOneLine(answer)
  }
  const fateOf = ({ open: stands, closed }: ReturnType<typeof proposalsIn>[number]): string => {
    if (closed !== null) return texts.closed(closed.how, asOneLine(closed.evidence), answerOf(closed))
    if (stands?.item !== undefined) return texts.given(stands.item)
    return stands?.holder === 'coordinator' ? texts.unanswered : texts.asked
  }
  const before = proposalsIn(ledger.items, readers).map((one) => texts.fate(asOneLine(one.text), fateOf(one)))
  const entries = openEntries(ledger.items)
  const outlook = await readOutlook($, scope, { work, plan, helpers, lines: log.items, ledger: entries }, session)
  const forecast = outlook === null ? [] : forecastLines({ work, plan, session, helpers, lines: log.items, outlook })
  // As the person was told it, which the line in the log is not rounded to.
  const told = saidIn(null, log.items, session.name)
  const questions = entries.filter(({ kind, holder }) => kind === 'question' && holder === 'person')
  const check = checkRuns(session.name, helpers, log.items)
  const bounds = [
    ...(told === null ? [] : [texts.toldEnd(told.end)]),
    ...likelyEnd(outlook),
    ...(week === null ? [] : [texts.week(week)]),
    texts.atOnce(Number(limit) || mostAtOnce),
    ...(check === null ? [] : [texts.check(asOneLine(check.command), check.first, check.last)]),
  ].join(' ')
  const sections: readonly (readonly [string, readonly string[]])[] = [
    [texts.openParts, [texts.asOf(planFile(folder)), ...open.map((part) => describePart(part, { plan, session, helpers }))]],
    [texts.merged, namesOf(others.filter(({ landed }) => landed !== undefined))],
    [texts.done, finished.length === 0 ? [] : [texts.doneAs, ...finished]],
    [
      texts.forecast,
      [
        ...[texts.forecastAsOf(timeAt(await $.clock.now())), ...forecast, bounds],
        ...(questions.length === 0 ? [] : [texts.questions(questions.map(({ text }) => asOneLine(text)))]),
        ...(driven.length === 0 ? [] : [texts.driven(driven)]),
      ],
    ],
    [texts.earlier, before.length === 0 ? [] : [before.join('\n')]],
  ]
  return sections
    .filter(([, blocks]) => blocks.length > 0)
    .map(([heading, blocks]) => [`## ${heading}`, ...blocks].join('\n\n'))
    .join('\n\n')
}

/** The end as `estimate` names it, which the count alone falls far short of. While a stop holds the work there is none. */
function likelyEnd(outlook: Outlook | null): readonly string[] {
  if (outlook === null || outlook.isHeld) return []
  const { likely, end, forecast, tooMuch } = outlook
  if (likely === null || end === null) return []
  return [texts.likelyEnd(end, { basis: likely.basis, isPartial: forecast.unmeasured.length > 0, isPaused: tooMuch !== null })]
}

/** Whether its run was made. What was seen of a landing that was undone since counts no more. */
const isShown = ({ evidence = [] }: PlannedRequirement): boolean => evidence.some(({ kind, landing }) => kind === 'driven' && landing === null)

/** A part with what it writes, what it waits for and its requirement lines, but for those of another session. */
export function describePart(
  part: PlannedItem,
  { plan, session: { name }, helpers }: { readonly plan: Plan; readonly session: Session; readonly helpers: readonly Helper[] },
): string {
  const { items = [], requirements = [] } = plan
  const marks = texts.marks({
    isSeen: part.face === true,
    isHigh: part.tier === 'high',
    isAtWork: helpers.some((one) => one.item === part.id && isUnderWay(one)),
    flows: (part.flows ?? []).map(asOneLine),
  })
  const waits = (part.after ?? []).flatMap((id) => {
    const other = items.find((one) => one.id === id)
    if (other === undefined || other.landed !== undefined || other.dropped !== undefined) return []
    const shared = [
      ...part.paths.filter((path) => isDeclared(other, path)),
      ...other.paths.filter((path) => isDeclared(part, path)),
    ]
    return [texts.waits(id, [...new Set(shared)].map(asOneLine))]
  })
  const own = requirements.filter((one) => part.requirements.includes(one.id) && !isElsewhere(one, [name]))
  return [
    texts.part(part.id, asOneLine(part.title)),
    '',
    ...(marks === null ? [] : [marks]),
    texts.writes(part.paths.map(asOneLine)),
    ...waits,
    ...own.map(describeRequirement),
  ].join('\n')
}

export function describeRequirement({ id, statement, source, kind, proof }: PlannedRequirement): string {
  const how = asOneLine(kind === undefined ? proof : `${kind}: ${proof}`)
  return texts.requirement(briefTexts.requirement(id, asOneLine(statement), asOneLine(source), how))
}

interface Measured {
  readonly work: Work
  readonly plan: Plan
  readonly session: Session
  readonly helpers: readonly Helper[]
  readonly lines: readonly LogLine[]
  readonly outlook: Outlook
}

/** What is still to come, and for each job what one agent takes and what each merged part took, beside the session before. */
function forecastLines({ work, plan, session, helpers, lines, outlook: { forecast, minutes } }: Measured): readonly string[] {
  const { toCome } = forecast
  const forEach = (name: string | undefined, asked: Job) => {
    const landed = lines.filter((line) => isOfKind(line, 'landed')).filter((line) => line.session === name)
    const parts = new Set(landed.flatMap(({ item }) => (plan.items?.find(({ id }) => id === item)?.landed === undefined ? [] : [item])))
    const done = helpers.filter((one) => one.session === name && one.job === asked && one.report !== null)
    const teams = [...parts].map((part) => done.filter(({ item }) => item === part)).filter((team) => team.length > 0)
    /** Of the parts of which each agent has its figure, since one without would look cheap. */
    const forPart = (figuresOf: (team: readonly Helper[]) => readonly number[]): number | null => {
      const sums = teams.flatMap((team) => {
        const figures = figuresOf(team)
        return figures.length < team.length ? [] : [figures.reduce((sum, one) => sum + one, 0)]
      })
      return middle(sums, 1) ?? null
    }
    return { agents: teams.flat(), minutes: forPart((team) => minutesOf(team, lines)), use: forPart(usesOf) }
  }
  const rounded = (number: number | null | undefined): number | null => (number == null ? null : Math.round(number))
  const jobLines = jobs
    .filter((one) => toCome.includes(one) || helpers.some(({ session: own, job: its }) => own === session.name && its === one))
    .map((one) => {
      const [here, before] = [forEach(session.name, one), forEach(sessionBefore(work, session)?.name, one)]
      const all = [...here.agents, ...before.agents]
      const isOneKind = all.every((other) => all[0] !== undefined && isAlike(other, all[0]))
      const usage = !isOneKind || here.use === null || before.use === null || before.use <= 0 ? null : here.use / before.use
      const taken = { minutes: rounded(here.minutes), before: isOneKind ? rounded(before.minutes) : null, usage }
      return texts.job(one, toCome.filter((other) => other === one).length, rounded(minutes.get(one)), taken)
    })
  const ahead = texts.ahead(toCome.length, forecast.minutes === null ? null : Math.ceil(forecast.minutes))
  return jobLines.length === 0 ? [ahead] : [ahead, jobLines.join('\n')]
}
