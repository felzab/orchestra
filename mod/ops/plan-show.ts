// Prints the plan: its items, the state of each requirement, and what the plan leaves out. `status` prints the first two,
// and `end` asks for the last.
import type { EngineInterface } from 'claude-code'
import {
  amendmentsFile,
  ledgerFolder,
  planFile,
  requestFile,
  rulingsFile,
  workFile,
  workFolder,
} from '../core/paths.ts'
import { findGaps } from '../core/plan-gaps.ts'
import {
  type Amendment,
  asAmendment,
  asLedgerLine,
  asPlan,
  asRuling,
  asWork,
  type Plan,
  type PlannedItem,
  type Ruling,
  type Work,
} from '../core/records.ts'
import { type TableRow, tableOf } from '../core/requirement-table.ts'
import type { Call, Found, Gathered, Operation, Outcome, Scope, Section } from '../core/types.ts'
import { readHeld } from '../io/holder.ts'
import { readJson, readLines } from '../io/store.ts'
import { endUnreadable, nameFile, step } from '../io/work.ts'
import { gapLines } from '../text/plan-gaps.ts'
import { planShowByHand, planShowStep, planShowTexts } from '../text/plan-show.ts'
import { tableTexts } from '../text/requirement-table.ts'
import { statusTexts } from '../text/status.ts'
import { readNumbers } from './plan.ts'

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
  const rows = await readTable($, folder, work, plan)
  const gaps = await step(planShowStep, () => nameGaps($, folder, work, plan))
  const parts = [
    describePlan(plan, rows, 'all'),
    gaps.length === 0 ? [planShowTexts.noGaps] : [planShowTexts.gapsHeading, ...gaps.map((line) => `- ${line}`)],
  ]
  const text = parts
    .filter((lines) => lines.length > 0)
    .map((lines) => lines.join('\n'))
    .join('\n\n')
  return { kind: gaps.length === 0 ? 'ran' : 'failed', text }
}

/** What `status` prints of the plan. A file that cannot be read is named by the health block. */
export function tableSection($: EngineInterface): Section {
  return {
    name: 'requirement table',
    lines: async (call) => {
      const found = await readStanding($, call)
      if (found.kind !== 'found') return []
      const { folder, work, plan } = found.value
      return describePlan(plan, await readTable($, folder, work, plan), call.caller === 'coordinator' ? 'due' : 'all')
    },
  }
}

/** The plan of the work this folder names, whichever conversation works there: nothing here is written. */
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

/** The two files beside the plan that a state is judged by. */
async function readBeside(
  $: EngineInterface,
  folder: string,
): Promise<{ readonly amendments: Gathered<Amendment>; readonly rulings: Gathered<Ruling> }> {
  const [amendments, rulings] = await Promise.all([
    readLines($, amendmentsFile(folder), asAmendment),
    readLines($, rulingsFile(folder), asRuling),
  ])
  return { amendments, rulings }
}

/** Each requirement of the plan with its state. A file that cannot be read is named by whoever asks for the gaps. */
export async function readTable(
  $: EngineInterface,
  folder: string,
  work: Work,
  plan: Plan,
): Promise<readonly TableRow[]> {
  const { amendments, rulings } = await readBeside($, folder)
  return tableOf({ plan, work, amendments: amendments.items, rulings: rulings.items })
}

/** The items and the requirements, a line each. With `due` only the requirements that need something have one. */
function describePlan(plan: Plan, rows: readonly TableRow[], which: 'all' | 'due'): readonly string[] {
  const { items = [] } = plan
  // Of an item whose requirements were all left out nothing is to be done, and nobody did it.
  const progressOf = (item: PlannedItem): 'done' | 'open' | 'empty' => {
    const held = rows.filter(({ requirement }) => item.requirements.includes(requirement.id))
    const own = held.filter(({ state }) => state !== 'dropped' && state !== 'amended')
    if (own.length === 0) return held.length === 0 ? 'open' : 'empty'
    return own.every(({ state }) => state === 'proven') ? 'done' : 'open'
  }
  const counted = [...new Set(rows.map(({ state }) => state))].map(
    (state) => [state, rows.filter((row) => row.state === state).length] as const,
  )
  return [
    ...(items.length === 0 ? [] : [statusTexts.itemsHeading]),
    ...items.map((item) => statusTexts.item(item, progressOf(item))),
    ...(rows.length === 0 ? [] : [tableTexts.counts(counted)]),
    ...rows.filter(({ isDue }) => which === 'all' || isDue).map(tableTexts.row),
  ]
}

/**
 * What the plan leaves out, a sentence each, with each file that may hold a wish nobody has read. `plan` is `null` where
 * the work has none.
 */
export async function nameGaps(
  $: EngineInterface,
  folder: string,
  work: Work,
  plan: Plan | null,
): Promise<readonly string[]> {
  const [{ sentences }, { rulings, amendments }, ledger] = await Promise.all([
    readNumbers($, folder),
    readBeside($, folder),
    readLines($, ledgerFolder(folder), asLedgerLine),
  ])
  const request = sentences.isMissing ? planShowTexts.noRequest(requestFile(folder)) : sentences.shut
  const gaps = findGaps({
    plan: plan ?? noPlan,
    work,
    sentences: sentences.known,
    ledger: ledger.items,
    rulings: rulings.items,
    amendments: amendments.items,
  })
  const shut = [...rulings.unreadable, ...amendments.unreadable, ...ledger.unreadable].map(nameFile)
  return [...gapLines(gaps), ...(request === null ? [] : [request]), ...shut]
}
