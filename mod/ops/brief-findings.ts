// The findings that stand open, as a part of the order of whoever mends them or takes up the work of who found them.
import type { EngineInterface } from 'claude-code'
import { findJob } from '../core/jobs.ts'
import { lineOf, onOneLine, readFacts, type OrderFacts as OrderRead } from '../core/order.ts'
import { reportPage } from '../core/paths.ts'
import type { LedgerEntry } from '../core/records.ts'
import { fenceOf } from '../core/report.ts'
import type { BriefPart, OrderFacts, RefusalFacts, Unreadable } from '../core/types.ts'
import { type Filed, hasStarted } from '../io/agents.ts'
import { readOpen } from '../io/ledger.ts'
import { briefTexts } from '../text/brief.ts'

/** The findings of an order, or why there is no order. */
export type Due =
  | {
      readonly kind: 'due'
      readonly findings: readonly LedgerEntry[]
      /** The ids of the item's other open ones. */
      readonly leftOut: readonly string[]
      /** Those of `findings` that another agent has been sent out for too, whose work nobody has taken up. */
      readonly shared: readonly { readonly id: string; readonly agent: string }[]
    }
  /** The call names ids that are no open findings of the item. */
  | { readonly kind: 'notGiven'; readonly ids: readonly string[] }
  /** The order before named these, which the coordinator holds still and no item has. */
  | { readonly kind: 'unplaced'; readonly ids: readonly string[] }
  | { readonly kind: 'unreadable'; readonly file: Unreadable }

/**
 * For a fix and for the successor of a writer, the open findings the ledger gives to the item: those the call names, and
 * else those the order `before` of the agent whose work it takes up named, and where none of these is open there, all. For the successor of any other
 * agent those that agent found, or one before it in the line, since it has to read their repair.
 */
export async function findDue(
  $: EngineInterface,
  { item, job, input, folder, scope, orders }: RefusalFacts,
  before: OrderRead | null,
): Promise<Due> {
  const { after, findings: named } = input as { readonly after?: string; readonly findings?: readonly string[] }
  if (job !== 'fix' && after === undefined) return { kind: 'due', findings: [], leftOut: [], shared: [] }
  // The work's folder bears its name.
  const { items, unreadable } = await readOpen($, scope, folder.slice(folder.lastIndexOf('/') + 1))
  // It may hold a finding, which the order would then leave out without a word.
  const [shut] = unreadable
  if (shut !== undefined) return { kind: 'unreadable', file: shut }
  const open = items.filter(({ kind }) => kind === 'finding')
  if (!isWriter(job)) {
    const line = after === undefined ? [] : lineOf((await orders()).items, after)
    const found = open.filter(({ from = '' }) => line.includes(from.split(' ')[0] ?? ''))
    return { kind: 'due', findings: found, leftOut: [], shared: [] }
  }
  const given = open.filter((entry) => entry.item === item.id)
  const strange = (named ?? []).filter((id) => !given.some((entry) => entry.id === id))
  if (strange.length > 0) return { kind: 'notGiven', ids: strange }
  const isBefore = ({ id }: LedgerEntry): boolean => before?.findings.includes(id) === true
  const unplaced = open.filter((one) => isBefore(one) && one.item === undefined && one.holder === 'coordinator')
  if (named === undefined && unplaced.length > 0) return { kind: 'unplaced', ids: unplaced.map(({ id }) => id) }
  const isAsked = ({ id }: LedgerEntry): boolean => named === undefined || named.includes(id)
  const findings = given.filter(named === undefined && given.some(isBefore) ? isBefore : isAsked)
  const others = (await orders()).items.filter(({ name }) => name !== after)
  return {
    kind: 'due',
    findings,
    leftOut: given.filter((one) => !findings.includes(one)).map(({ id }) => id),
    shared: await findShared($, folder, others, findings),
  }
}

/** Which of the findings stand in one of these orders whose agent has started and whose work no order takes up. */
async function findShared(
  $: EngineInterface,
  folder: string,
  orders: readonly Filed[],
  findings: readonly LedgerEntry[],
): Promise<readonly { readonly id: string; readonly agent: string }[]> {
  const shared = []
  for (const { name, text } of orders) {
    const held = findings.filter(({ id }) => readFacts(text, name)?.findings.includes(id) === true)
    if (held.length === 0 || orders.some(({ succeeds }) => succeeds === name)) continue
    if (await hasStarted($, folder, name)) shared.push(...held.map(({ id }) => ({ id, agent: name })))
  }
  return shared
}

function isWriter(job: string): boolean {
  const found = findJob(job)
  return found.kind === 'job' && found.type === 'writer'
}

/** The section of the findings the order is for, each with its proof as it stands, and what the agent does with them. */
export function findingsPart(_$: EngineInterface): BriefPart {
  return {
    name: 'findings',
    applies: ({ findings = [] }) => findings.length > 0,
    text: ({ job, folder, findings = [] }: OrderFacts) =>
      Promise.resolve(
        [
          `## ${briefTexts.findings}`,
          isWriter(job) ? briefTexts.confirmFirst : briefTexts.foundBefore,
          ...findings.flatMap((entry) => describe(folder, entry)),
        ].join('\n\n'),
      ),
  }
}

/** The finding on one line, and its proof in a fence, so that no line of either reads as one of the order's own. */
function describe(folder: string, { id, class: weight, text, harm, proof = '', from }: LedgerEntry): readonly string[] {
  const [, name, round, place = ''] = /^(\S+) (\d+) (\S+)$/.exec(from ?? '') ?? []
  // The page numbers no line of what an agent met beside its task.
  const number = place.startsWith('B') ? null : place
  const page = name === undefined ? null : briefTexts.foundIn(reportPage(folder, name, Number(round)), number)
  const fence = fenceOf(proof)
  return [
    briefTexts.finding(id, weight ?? null, onOneLine(text), page),
    ...(from === undefined && harm !== undefined ? [briefTexts.harm(onOneLine(harm))] : []),
    proof.trim() === '' ? briefTexts.unproven : `${fence}\n${proof}\n${fence}`,
  ]
}
