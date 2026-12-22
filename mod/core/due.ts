// What is due at the end of a turn of the main conversation, and the one line that names it.
import { isClosedByStart } from '../text/dispatch.ts'
import { dueTexts } from '../text/due.ts'
import { asOneLine, type OrderFacts } from './order.ts'
import { readyItems } from './ready.ts'
import { type Helper, isOfKind, type LedgerEntry, type LogLine, type Plan, type Session } from './records.ts'

/** What was read of the work. What could not be read is missing here, and the rest is named all the same. */
export interface DueFacts {
  readonly session: Session
  readonly isWeekHeld: boolean
  readonly isAway: boolean
  readonly plan: Plan | null
  readonly helpers: readonly Helper[]
  /** The names of the agents that run. */
  readonly running: readonly string[]
  /** The names of the agents whose report of their present round is filed. */
  readonly filed: readonly string[]
  /** As `unlandedAgents` gives them, or `null` where git could not say. */
  readonly unlanded: readonly Helper[] | null
  /** The open entries of the ledger. */
  readonly entries: readonly LedgerEntry[]
  readonly log: readonly LogLine[]
  readonly orders: readonly (Pick<OrderFacts, 'item' | 'succeeds'> & { readonly name: string })[]
}

/** One thing that is due. `key` holds its state, so that a thing whose state has changed is another one. */
interface Due {
  readonly key: string
}

/** What `toldDue` holds of this line begins so, since the text on the week's stop notes there too. */
const mark = 'due '

/**
 * The line, or `null` where nothing is due that `told` does not hold, what `told` is from then on, and the entries to be
 * closed. A thing that is not due now, or is silent, leaves `told`, so that it is named once it is due again. An entry
 * with `reset` that no start closes is closed at the end of a turn after the one that named it: a line that did not go in
 * is named again, and an entry closed with it would be lost.
 */
export function nameDue(
  facts: DueFacts,
  told: readonly string[],
): { readonly line: string | null; readonly told: readonly string[]; readonly closes: readonly string[] } {
  const reports = findUnjudged(facts)
  const entries = findCome(facts)
  const { accepted, sentBack } = findJudged(facts)
  const ready = findReady(facts, new Set([...reports, ...accepted, ...sentBack].map(({ item }) => item)))
  const questions = facts.entries.filter(({ kind }) => kind === 'question')
  const asking = questions
    .filter(({ holder }) => holder === 'coordinator')
    .map(({ id, agent = '' }) => ({ key: `question ${id}`, id, agent }))
  const isHeld = facts.isAway || facts.session.stoppedAt !== null
  const unasked = questions
    .filter(({ holder, askedAt }) => !isHeld && holder === 'person' && askedAt === undefined)
    .map(({ id }) => ({ key: `unasked ${id}` }))

  const isTold = ({ key }: Due): boolean => told.includes(`${mark}${key}`)
  const fresh = <T extends Due>(all: readonly T[]): readonly T[] => all.filter((one) => !isTold(one))
  const begin = fresh(ready).map(({ item }) => item)
  const sentences = [
    ...fresh(reports).map(({ name, round }) => dueTexts.unjudged(name, round)),
    ...fresh(entries).map(({ entry, why }) => dueTexts.entry(entry.id, why, asOneLine(entry.text))),
    ...(begin.length === 0 ? [] : [dueTexts.ready(begin)]),
    ...fresh(accepted).map(({ item, name }) => dueTexts.accepted(item, name)),
    ...fresh(sentBack).map(({ item, name }) => dueTexts.sentBack(item, name)),
    ...fresh(asking).map(({ id, agent }) => dueTexts.question(id, agent)),
    ...(fresh(unasked).length === 0 ? [] : [dueTexts.unasked(unasked.length)]),
  ]
  const due: readonly Due[] = [...reports, ...entries, ...ready, ...accepted, ...sentBack, ...asking, ...unasked]
  return {
    line: sentences.length === 0 ? null : [dueTexts.opening, ...sentences].join(' '),
    told: [...told.filter((key) => !key.startsWith(mark)), ...due.map(({ key }) => `${mark}${key}`)],
    closes: entries
      .filter((one) => isTold(one) && one.entry.trigger === 'reset' && !isClosedByStart(one.entry))
      .map(({ entry }) => entry.id),
  }
}

const roundOf = ({ rounds = 1 }: Helper): number => rounds

/** The reports nobody has judged: that of its last round of each agent of this session, since `judge` takes no other. */
function findUnjudged({ session, helpers, running, filed, log }: DueFacts) {
  const judged = new Set(
    log.flatMap((line) => (isOfKind(line, 'judged') ? [`${line.agent} ${String(line.round)}`] : [])),
  )
  return helpers
    .filter((one) => one.session === session.name && filed.includes(one.name) && !running.includes(one.name))
    .map((one) => ({ name: one.name, round: roundOf(one), item: one.item ?? null }))
    .filter(({ name, round }) => !judged.has(`${name} ${String(round)}`))
    .map((one) => ({ ...one, key: `report ${one.name} ${String(one.round)}` }))
}

/** The entries whose trigger has come, each with the reason. While the person's stop stands every one is silent. */
function findCome(facts: DueFacts) {
  if (facts.session.stoppedAt !== null) return []
  return facts.entries.flatMap((entry) => {
    const why = whyCome(entry, facts)
    return why === null ? [] : [{ key: `entry ${entry.id} ${entry.trigger ?? ''}`, entry, why }]
  })
}

function whyCome({ kind, trigger = '' }: LedgerEntry, facts: DueFacts): string | null {
  const { isWeekHeld, running, plan, helpers, filed } = facts
  if (trigger === 'reset') return isWeekHeld ? null : dueTexts.weekFree
  // Where an agent runs, the text at its end names what waits for a free place.
  if (trigger === 'slot') return isWeekHeld || running.length > 0 ? null : dueTexts.slotFree
  // `landed:<agent>` on a dispatch or a message is the hold of a landing that runs.
  if (kind !== 'action') return null
  const [event, name = ''] = trigger.split(':')
  if (event === 'landed') {
    const item = plan?.items?.find(({ id }) => id === name)
    if (item?.dropped !== undefined) return dueTexts.dropped(name, asOneLine(item.dropped))
    return item?.landed === undefined ? null : dueTexts.landed(name)
  }
  const agent = event === 'reported' ? helpers.find((one) => one.name === name) : undefined
  if (agent === undefined || agent.state === 'dispatched' || agent.state === 'running') return null
  // One that ended without the call has its last text filed by the program.
  return filed.includes(name) && agent.state !== 'ended' ? dueTexts.reported(name) : dueTexts.unreported(name)
}

/** A judgement of the log, with the agent it is about. */
interface Judgement {
  readonly agent: Helper
  readonly round: number
  readonly verdict: 'accepted' | 'sent-back'
  readonly at: string
  /** Whether its agent began another round since, or its work landed or was given up. */
  readonly isOver: boolean
}

/** Every judgement of the log, in its order. */
function readJudgements({ helpers, log }: DueFacts): readonly Judgement[] {
  return log.flatMap((line, index) => {
    if (!isOfKind(line, 'judged')) return []
    const { round, verdict, at } = line
    const agent = helpers.find(({ name }) => name === line.agent)
    if (agent === undefined) return []
    const isEnd = (later: LogLine): boolean =>
      (isOfKind(later, 'landed') || isOfKind(later, 'discarded')) && later.agent === agent.name
    return [{ agent, round, verdict, at, isOver: roundOf(agent) > round || log.slice(index + 1).some(isEnd) }]
  })
}

/**
 * The items whose last judgement still waits for its next step: the landing of a writer's accepted report, and a report
 * that was sent back until an agent has taken it up. While the person's stop stands both are silent.
 */
function findJudged(facts: DueFacts) {
  const { session, plan, helpers, running, unlanded, entries, orders } = facts
  const judged = session.stoppedAt === null ? readJudgements(facts) : []
  const open = (plan?.items ?? []).filter(({ dropped }) => dropped === undefined)
  const due = (item: string, { agent: { name }, round, verdict }: Judgement) => ({
    key: `${verdict} ${item} ${name} ${String(round)}`,
    item,
    name,
  })
  const accepted = open.flatMap(({ id }) => {
    const work = judged.findLast(({ agent }) => agent.item === id && agent.type === 'orchestra:writer')
    if (work?.verdict !== 'accepted' || work.isOver) return []
    const { name } = work.agent
    const isTakenUp = running.includes(name) || orders.some(({ succeeds }) => succeeds === name)
    return !isTakenUp && unlanded?.some((one) => one.name === name) === true ? [due(id, work)] : []
  })
  const sentBack = open.flatMap(({ id }) => {
    const last = judged.findLast(({ agent }) => agent.item === id)
    if (last?.verdict !== 'sent-back' || last.isOver) return []
    const { name } = last.agent
    // An order whose agent has no record stands ready to go out, and a message that is held goes out with its entry.
    const isLater = (order: string): boolean => {
      const { dispatchedAt } = helpers.find((one) => one.name === order) ?? {}
      return dispatchedAt === undefined || Date.parse(dispatchedAt) >= Date.parse(last.at)
    }
    const isTakenUp =
      helpers.some((one) => one.item === id && running.includes(one.name)) ||
      orders.some((order) => order.item === id && order.name !== name && isLater(order.name)) ||
      entries.some(({ kind, agent }) => kind === 'message' && agent === name)
    return isTakenUp ? [] : [due(id, last)]
  })
  return { accepted, sentBack }
}

/**
 * The items an agent can be sent out for, but those in `named`, which are named by what comes first for them. None while
 * new agents are held: by the person's stop, by the week, or where a dispatch waits for a free place.
 */
function findReady(
  { session, isWeekHeld, plan, unlanded, entries, orders }: DueFacts,
  named: ReadonlySet<string | null>,
) {
  const waiting = entries.filter(({ kind }) => kind === 'dispatch')
  const isFull = waiting.some(({ trigger }) => trigger === 'slot')
  if (session.stoppedAt !== null || isWeekHeld || isFull || plan === null || unlanded === null) return []
  const claimed = entries.filter(({ kind }) => kind === 'claim').map(({ text }) => text)
  // One whose dispatch waits is named by that entry.
  const held = orders.filter(({ name }) => waiting.some(({ agent }) => agent === name)).map(({ item }) => item)
  return readyItems(plan, unlanded, claimed)
    .filter(({ id }) => !named.has(id) && !held.includes(id))
    .filter(({ id, paths }) => paths.length > 0 || !orders.some(({ item }) => item === id))
    .map(({ id, after = [] }) => ({ key: `ready ${[id, ...after].join(' ')}`, item: id }))
}
