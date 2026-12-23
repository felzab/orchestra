// The one reader of what a session leaves for the next: its note, and the lines of the next specification that changed.
//
// `end` writes the order itself, since no item of the plan is about it. The order's name tells a later call that the
// reading went out, so what is corrected for its findings sends out no second one.
import type { EngineInterface } from 'claude-code'
import { readFacts } from '../core/order.ts'
import { agentsFolder, amendmentsFile, noteFile, planFile } from '../core/paths.ts'
import { asAmendment, asHelper, type Helper, isOfKind, type PlannedItem, type PlannedSession } from '../core/records.ts'
import type { EndFacts, EndPart, Gathered } from '../core/types.ts'
import { type Filed, readOrders } from '../io/agents.ts'
import { historyOf } from '../io/history.ts'
import { readOpen } from '../io/ledger.ts'
import { readEntries, readLines } from '../io/store.ts'
import { nameFile } from '../io/work.ts'
import { briefCallTexts } from '../text/brief.ts'
import { dispatchTexts } from '../text/dispatch.ts'
import { readingStep, readingTexts } from '../text/end-reading.ts'
import { hasReportOfRound } from './agents-section.ts'
import { once, writeBrief } from './brief.ts'

const job = 'read-plan'

export function readingParts($: EngineInterface): readonly EndPart[] {
  return [{ kind: 'bar', name: readingStep, ask: (facts) => askReading($, facts) }]
}

/** An order, with the record of its agent, `null` where that one never began. */
interface Ordered extends Filed {
  readonly agent: Helper | null
}

/** Why the session stays open for the reading, or `null`. `end` itself asks about agents that run, before this. */
async function askReading($: EngineInterface, facts: EndFacts): Promise<string | null> {
  const { call, folder, work, session, next, lines } = facts
  if (next === null || session.way === 'quick') return null
  const [filed, agents] = await Promise.all([
    readOrders($, folder),
    readEntries($, agentsFolder(folder), asHelper),
  ])
  const [shut] = [...filed.unreadable, ...agents.unreadable]
  if (shut !== undefined) return nameFile(shut)
  const orders = filed.items.map(
    (one): Ordered => ({ ...one, agent: agents.items.find(({ id }) => id === one.name)?.value ?? null }),
  )
  const first = `${session.name}-${job.toUpperCase()}`
  const mine = orders.findLast(({ name }) => name === first || name.startsWith(`${first}-`))
  if (mine === undefined) return giveOut($, facts, next, orders)
  const { name, path, agent } = mine
  if (agent === null) return `${readingTexts.goesOut}\n\n${callOf(name, path, session.name)}`
  // One whose last round ended without a report has read nothing for anybody.
  if (!hasReportOfRound(folder, agent)) return giveOut($, facts, next, orders)

  const verdict = lines
    .filter((line) => isOfKind(line, 'judged'))
    .findLast((line) => line.agent === name && line.round === (agent.rounds ?? 1))?.verdict
  if (verdict === undefined) return readingTexts.notJudged(name)
  if (verdict === 'sent-back') return readingTexts.sentBack(name)
  const ledger = await readOpen($, call, work.name)
  const [unread] = ledger.unreadable
  if (unread !== undefined) return nameFile(unread)
  const open = ledger.items.filter(({ kind, from }) => kind === 'finding' && from?.startsWith(`${name} `))
  return open.length === 0 ? null : readingTexts.openFindings(open)
}

/** The call that starts the agent of an order that stands already, as `brief` gave it. */
const callOf = (name: string, path: string, item: string): string => {
  const agent = {
    subagent_type: 'orchestra:reviewer',
    name,
    description: briefCallTexts.description(job, item),
    prompt: dispatchTexts.orderLine(path),
  }
  return `${briefCallTexts.briefed(path)}\n${JSON.stringify(agent, null, 2)}`
}

/** Writes the order and gives the call that starts its agent, or why no order was written. */
async function giveOut(
  $: EngineInterface,
  facts: EndFacts,
  next: PlannedSession,
  orders: readonly Ordered[],
): Promise<string> {
  const { call, folder, work, session } = facts
  const changed = await findChanged($, facts, next, orders)
  const [shut] = changed.unreadable
  if (shut !== undefined) return nameFile(shut)
  const specification = next.specification === null ? planFile(folder) : `${folder}/${next.specification}`
  const item: PlannedItem = { id: session.name, title: readingTexts.title, paths: [], requirements: [], premises: [] }
  const outcome = await writeBrief(
    $,
    call,
    {
      kind: 'read',
      facts: {
        item,
        job,
        session,
        input: { notes: readingTexts.notes(noteFile(folder, session.name), specification, changed.items) },
        folder,
        scope: call,
        isPlanSession: session.name === `${work.name}-plan`,
        history: once(() => historyOf($, call.place.workspace)),
        orders: () => Promise.resolve({ items: orders, unreadable: [] }),
      },
      told: [],
      held: work.name,
      job,
      work,
      requirements: [],
      earlier: null,
      handedOn: [],
    },
    { parts: [], refusals: [], rules: [] },
  )
  if (outcome.kind === 'refused') return outcome.refusal.reason
  return outcome.kind === 'ran' ? `${readingTexts.goesOut}\n\n${outcome.text}` : outcome.text
}

/**
 * The ids of the next session's requirements that an amendment of any session changed and no reader has read since: one
 * counts as read where the order of a reader whose last round has its report names it and no amendment came after that
 * reader began.
 */
async function findChanged(
  $: EngineInterface,
  { folder, plan }: EndFacts,
  next: PlannedSession,
  orders: readonly Ordered[],
): Promise<Gathered<string>> {
  const { items: amendments, unreadable } = await readLines($, amendmentsFile(folder), asAmendment)
  const readings = orders.flatMap(({ name, text, agent }) =>
    agent !== null && hasReportOfRound(folder, agent) && readFacts(text, name)?.job === job
      ? [{ ids: [...text.matchAll(/\bREQ-\d+\b/g)].map(([id]) => id), at: Date.parse(agent.dispatchedAt ?? '') }]
      : [],
  )
  const isUnread = (id: string): boolean => {
    const last = amendments.findLast(({ changes }) => changes.some(({ requirement }) => requirement === id))
    return last !== undefined && !readings.some(({ ids, at }) => ids.includes(id) && at >= Date.parse(last.at))
  }
  const theirs = (plan?.requirements ?? []).filter(({ session }) => session === next.name)
  return { items: theirs.map(({ id }) => id).filter(isUnread), unreadable }
}
