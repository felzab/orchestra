// The order of a fresh reader who looks for what the plan could save, written by the program whole.
import type { EngineInterface } from 'claude-code'
import { isDeclared } from '../core/declared.ts'
import { StepFailed } from '../core/fault.ts'
import { forecastOf, minutesByJob } from '../core/forecast.ts'
import { type Job, jobs } from '../core/jobs.ts'
import { isPlanning } from '../core/names.ts'
import { standingNotes } from '../core/noted.ts'
import { asOneLine, readFacts } from '../core/order.ts'
import { agentsFolder, ledgerFolder, logFolder, planFile, workFile } from '../core/paths.ts'
import {
  asHelper,
  asLedgerLine,
  asLogLine,
  asPlan,
  asWork,
  type Helper,
  isOfKind,
  type LogLine,
  type Plan,
  type PlannedItem,
  type Session,
  type Work,
} from '../core/records.ts'
import { isSavingsOrder, openParts, partsOfSession, proposalsIn, savingsChecklist, savingsReaders } from '../core/savings.ts'
import type { BriefPart, Call, OrderFacts } from '../core/types.ts'
import { isElsewhere } from '../core/ready.ts'
import { meanUse, sessionBefore } from '../core/waste.ts'
import { type Filed, readOrders } from '../io/agents.ts'
import { appliesRule } from '../io/checklists.ts'
import { historyOf } from '../io/history.ts'
import { readEntries, readJson, readLines } from '../io/store.ts'
import { step } from '../io/work.ts'
import { briefTexts } from '../text/brief.ts'
import { savingsOrder as texts, savingsSteps, savingsTexts } from '../text/savings.ts'
import { lessonsPart } from './brief-lessons.ts'
import { once, writeBrief } from './brief.ts'

const job: Job = 'read-plan'

export function savingsPart($: EngineInterface): BriefPart {
  return {
    name: 'savings',
    applies: ({ job: asked, input }) =>
      asked === job && Array.isArray(input.checklists) && isSavingsOrder(input.checklists.map((name) => `/${String(name)}.md`)),
    text: (facts) => describe($, facts),
  }
}

/**
 * Writes the order of the reader who is due and gives the call that sends them out, or names the order that waits to go out
 * already. `orders` and `helpers` are those of the work.
 */
export async function giveReading(
  $: EngineInterface,
  call: Call,
  { folder, work, session }: { readonly folder: string; readonly work: Work; readonly session: Session },
  orders: readonly Filed[],
  helpers: readonly Helper[],
): Promise<string> {
  const item: PlannedItem = { id: `${session.name}-SAVINGS`, title: texts.title, paths: [], requirements: [], premises: [] }
  const waiting = orders.find(
    ({ name, text }) => readFacts(text, name)?.item === item.id && !helpers.some((one) => one.name === name),
  )
  if (waiting !== undefined) return savingsTexts.waits(waiting.name, waiting.path)
  const facts = {
    ...{ item, job, session, input: { checklists: [savingsChecklist] }, folder, scope: call },
    isPlanSession: isPlanning(work, session.name),
    history: once(() => historyOf($, call.place.workspace)),
    orders: () => Promise.resolve({ items: orders, unreadable: [] }),
  }
  const outcome = await step(savingsSteps.writeOrder, () =>
    writeBrief(
      $,
      call,
      { kind: 'read', facts, told: [], held: work.name, job, work, requirements: [], earlier: null, handedOn: [] },
      { parts: [savingsPart($), lessonsPart($)], refusals: [], rules: [appliesRule($)] },
    ),
  )
  if (outcome.kind === 'refused') return outcome.refusal.reason
  return outcome.kind === 'ran' ? `${savingsTexts.goesOut}\n\n${outcome.text}` : outcome.text
}

/** What the reader reads: the open parts whole, the forecast, the runs nobody planned, and what was proposed before. */
async function describe($: EngineInterface, { session, folder }: OrderFacts): Promise<string> {
  const [record, planned, agents, log, orders, ledger] = await Promise.all([
    readJson($, workFile(folder), asWork),
    readJson($, planFile(folder), asPlan),
    readEntries($, agentsFolder(folder), asHelper),
    readLines($, logFolder(folder), asLogLine),
    readOrders($, folder),
    readLines($, ledgerFolder(folder), asLedgerLine),
  ])
  if (record.kind !== 'found' || planned.kind !== 'found') throw new StepFailed(savingsSteps.readPlan, new Error('not read'))
  const [work, plan] = [record.value, planned.value]
  const helpers = agents.items.map(({ value }) => value)
  const open = openParts(plan, work.kind, session.name)
  const merged = partsOfSession(plan, work.kind, session.name).filter(({ landed }) => landed !== undefined)
  const driven = (plan.requirements ?? [])
    .filter(({ id, kind }) => kind === 'driven' && open.some(({ requirements }) => requirements.includes(id)))
    .map(({ id }) => id)

  const held = orders.items.map(({ name, text }) => ({ name, checklists: readFacts(text, name)?.checklists ?? [] }))
  const readers = savingsReaders({ session, helpers, orders: held })
  const before = [
    ...standingNotes(log.items, session.name).flatMap(({ note, text, fate }) =>
      note === 'savings' && typeof fate === 'string' ? [texts.fate(asOneLine(text), asOneLine(fate))] : [],
    ),
    ...proposalsIn(ledger.items, readers).map(({ text, holder, closed }) => {
      if (closed !== null) return texts.fate(asOneLine(text), texts.closed(closed.how, asOneLine(closed.evidence)))
      return texts.fate(asOneLine(text), holder === 'coordinator' ? texts.unanswered : texts.asked)
    }),
  ]
  const forecast = forecastLines({ work, plan, session, helpers, lines: log.items, now: await $.clock.now() })
  const sections: readonly (readonly [string, readonly string[]])[] = [
    [texts.openParts, [texts.asOf(planFile(folder)), ...open.map((part) => describePart(part, plan, session))]],
    [texts.merged, merged.length === 0 ? [] : [merged.map(({ id, title }) => `${id} ${asOneLine(title)}`).join(', ')]],
    [texts.forecast, [...forecast, ...(driven.length === 0 ? [] : [texts.driven(driven)])]],
    [texts.earlier, before.length === 0 ? [] : [before.join('\n')]],
  ]
  return sections
    .filter(([, blocks]) => blocks.length > 0)
    .map(([heading, blocks]) => [`## ${heading}`, ...blocks].join('\n\n'))
    .join('\n\n')
}

function describePart(part: PlannedItem, plan: Plan, { name }: Session): string {
  const { items = [], requirements = [] } = plan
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
    texts.writes(part.paths.map(asOneLine)),
    ...waits,
    ...own.map(({ id, statement, source, kind, proof }) => {
      const how = asOneLine(kind === undefined ? proof : `${kind}: ${proof}`)
      return texts.requirement(briefTexts.requirement(id, asOneLine(statement), asOneLine(source), how))
    }),
  ].join('\n')
}

interface Measured {
  readonly work: Work
  readonly plan: Plan
  readonly session: Session
  readonly helpers: readonly Helper[]
  readonly lines: readonly LogLine[]
  readonly now: number
}

/** What is still to come, and for each job what one agent takes and what each merged part took, beside the session before. */
function forecastLines({ work, plan, session, helpers, lines, now }: Measured): readonly string[] {
  const minutes = minutesByJob(helpers, lines, session.name)
  const forecast = forecastOf({ kind: work.kind, plan, session, helpers }, minutes, now)
  if (forecast === null) return []
  const { toCome } = forecast
  const forEach = (name: string | undefined, asked: Job) => {
    const done = helpers.filter((one) => one.session === name && one.job === asked && one.report !== null)
    const landed = lines.filter((line) => isOfKind(line, 'landed')).filter((line) => line.session === name)
    const parts = new Set(landed.flatMap(({ item }) => (plan.items?.find(({ id }) => id === item)?.landed === undefined ? [] : [item])))
    const share = (each: number | undefined): number | null =>
      each === undefined || parts.size === 0 ? null : (each * done.length) / parts.size
    return { minutes: share(minutesByJob(done, lines, session.name).get(asked)), use: share(meanUse(done)) }
  }
  const rounded = (number: number | null | undefined): number | null => (number == null ? null : Math.round(number))
  const jobLines = jobs
    .filter((one) => toCome.includes(one) || helpers.some(({ session: own, job: its }) => own === session.name && its === one))
    .map((one) => {
      const [here, before] = [forEach(session.name, one), forEach(sessionBefore(work, session)?.name, one)]
      const usage = here.use === null || before.use === null || before.use <= 0 ? null : here.use / before.use
      const taken = { minutes: rounded(here.minutes), before: rounded(before.minutes), usage }
      return texts.job(one, toCome.filter((other) => other === one).length, rounded(minutes.get(one)), taken)
    })
  const ahead = texts.ahead(toCome.length, forecast.minutes === null ? null : Math.ceil(forecast.minutes))
  return jobLines.length === 0 ? [ahead] : [ahead, jobLines.join('\n')]
}
