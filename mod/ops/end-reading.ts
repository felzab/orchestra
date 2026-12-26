// The one reader of what a session leaves for the next: its note, and the lines of the next specification that changed.
//
// `end` writes the order itself, since no item of the plan is about it. The order's name tells a later call that the
// reading went out, so what is corrected for its findings sends out no second one.
import type { EngineInterface } from 'claude-code'
import { isLetStand } from '../core/covered.ts'
import { isPlanning } from '../core/names.ts'
import { readFacts } from '../core/order.ts'
import { agentsFolder, amendmentsFile, noteFile, planFile } from '../core/paths.ts'
import { asAmendment, asHelper, type Helper, isOfKind, type PlannedItem, type PlannedSession } from '../core/records.ts'
import { isSavingsOrder } from '../core/savings.ts'
import type { EndFacts, EndPart, Gathered } from '../core/types.ts'
import { type Filed, readOrders } from '../io/agents.ts'
import { appliesRule } from '../io/checklists.ts'
import { readSettings } from '../io/config.ts'
import { historyOf } from '../io/history.ts'
import { readOpen } from '../io/ledger.ts'
import { readEntries, readLines } from '../io/store.ts'
import { nameFile } from '../io/work.ts'
import { readingStep, readingTexts } from '../text/end-reading.ts'
import { hasReportOfRound } from './agents-section.ts'
import { giveCall, once, writeBrief } from './brief.ts'

const job = 'read-plan'

export function readingParts($: EngineInterface): readonly EndPart[] {
  return [{ kind: 'bar', name: readingStep, ask: (facts) => askReading($, facts) }]
}

/** An order, with the record of its agent, `null` where that one never began. */
interface Ordered extends Filed {
  readonly agent: Helper | null
}

/**
 * Why the session stays open for the reading, or `null`. `end` itself asks about agents that run and
 * about reports nobody judged, before this.
 */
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
  // One that was taken back is no order any more, and nobody goes out with it.
  const mine = orders.findLast(
    ({ name, text }) => (name === first || name.startsWith(`${first}-`)) && readFacts(text, name) !== null,
  )
  if (mine === undefined) return giveOut($, facts, next, orders)
  const { name, path, agent } = mine
  if (agent === null) {
    // Its job changes no file, so it gets no tree.
    const { layers } = await readSettings($, call)
    return `${readingTexts.goesOut}\n\n${giveCall({ name, job, item: session.name, path, hasTree: false, layers })}`
  }
  // One whose last round ended without a report has read nothing for anybody.
  if (!hasReportOfRound(folder, agent)) return giveOut($, facts, next, orders)

  const verdict = lines
    .filter((line) => isOfKind(line, 'judged'))
    .findLast((line) => line.agent === name && line.round === (agent.rounds ?? 1))?.verdict
  if (verdict === 'sent-back') return readingTexts.sentBack(name)
  const ledger = await readOpen($, call, work.name)
  const [unread] = ledger.unreadable
  if (unread !== undefined) return nameFile(unread)
  const open = ledger.items.filter((one) => one.kind === 'finding' && !isLetStand(one) && one.from?.startsWith(`${name} `))
  return open.length === 0 ? null : readingTexts.openFindings(open)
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
        isPlanSession: isPlanning(work, session.name),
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
    { parts: [], refusals: [], rules: [appliesRule($)] },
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
  const readings = orders.flatMap(({ name, text, agent }) => {
    const order = readFacts(text, name)
    // A reader of the plan for savings holds the lines and is not asked whether one can build from them.
    const isReading = order?.job === job && !isSavingsOrder(order.checklists)
    if (agent === null || !isReading || !hasReportOfRound(folder, agent)) return []
    return [{ ids: [...text.matchAll(/\bREQ-\d+\b/g)].map(([id]) => id), at: Date.parse(agent.dispatchedAt ?? '') }]
  })
  const isUnread = (id: string): boolean => {
    const last = amendments.findLast(({ changes }) => changes.some(({ requirement }) => requirement === id))
    return last !== undefined && !readings.some(({ ids, at }) => ids.includes(id) && at >= Date.parse(last.at))
  }
  const theirs = (plan?.requirements ?? []).filter(({ session }) => session === next.name)
  return { items: theirs.map(({ id }) => id).filter(isUnread), unreadable }
}
