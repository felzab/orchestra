// What is due at the end of a turn of the main conversation, and the one line that names it.
import { isClosedByStart } from '../text/dispatch.ts'
import { dueTexts } from '../text/due.ts'
import { asOneLine, type OrderFacts } from './order.ts'
import { acceptedOf, idleItems, isElsewhere, readyItems } from './ready.ts'
import { type SavingsLook, savingsDue } from './savings.ts'
import {
  type Helper,
  isOfKind,
  type LedgerEntry,
  type LogLine,
  type Plan,
  type PlannedItem,
  type Session,
  type Work,
} from './records.ts'

/** What was read of the work. What could not be read is missing here, and the rest is named all the same. */
export interface DueFacts {
  /** `null` where its record could not be read. */
  readonly work: Pick<Work, 'kind' | 'sessions'> | null
  readonly session: Session
  readonly isWeekHeld: boolean
  readonly isAway: boolean
  readonly plan: Plan | null
  readonly helpers: readonly Helper[]
  /** The names of the agents that run. */
  readonly running: readonly string[]
  /** The names of the files in `reports/`. */
  readonly filed: readonly string[]
  /** As `unlandedAgents` gives them, or `null` where git could not say or a record or the ledger could not be read. */
  readonly unlanded: readonly Helper[] | null
  /** The open entries of the ledger. */
  readonly entries: readonly LedgerEntry[]
  /** The item each of them holds and since when, as `givenItems` in `mod/io/ledger.ts` gives them. */
  readonly given: ReadonlyMap<string, { readonly item: string; readonly at: string }>
  /** `null` where a part of it could not be read, since what was judged is then unknown. */
  readonly log: readonly LogLine[] | null
  readonly orders: readonly (Pick<OrderFacts, 'item' | 'succeeds' | 'checklists'> & { readonly name: string })[]
}

/** One thing that is due. `key` holds its state, so that a thing whose state has changed is another one. */
interface Due {
  readonly key: string
}

/** What `toldDue` holds of this line begins so, since the text on the week's stop notes there too. */
const mark = 'due '

/**
 * The line, or `null` where nothing is due that `told` does not hold, what `told` is from then on, the entries to be
 * closed, and what a look at the plan for savings found, which the caller notes. A thing that is not due now, or is
 * silent, leaves `told`, so that it is named once it is due again. A dispatch
 * with `reset` or `go-on` that no start closes is closed at the end of a turn after the one that named it: a line that did not go in
 * is named again, and an entry closed with it would be lost. An action stays open until the coordinator settles it.
 */
export function nameDue(
  facts: DueFacts,
  told: readonly string[],
): {
  readonly line: string | null
  readonly told: readonly string[]
  readonly closes: readonly string[]
  readonly savings: SavingsLook | null
} {
  const entries = findCome(facts)
  const { reports, accepted, sentBack, ready } = findSteps(facts)
  const questions = facts.entries.filter(({ kind }) => kind === 'question')
  const asking = questions
    .filter(({ holder }) => holder === 'coordinator')
    .map(({ id, agent = '' }) => ({ key: `question ${id}`, id, agent, hasEnded: hasEnded(facts, agent) }))
  const isHeld = facts.isAway || facts.session.stoppedAt !== null
  const open = questions
    .filter(({ holder, askedAt }) => !isHeld && holder === 'person' && askedAt === undefined)
    .map(({ id }) => id)
  // One thing, since the sentence counts them: one that did not fit into a dialog is named again with those that are left.
  const unasked = open.length === 0 ? [] : [{ key: `unasked ${open.join(' ')}` }]
  const savings = savingsDue(facts)
  // Its reader is an agent, so it is named only once one may start.
  const isSilent = facts.isWeekHeld || facts.session.stoppedAt !== null
  const saving =
    savings === null || savings.sentence === null || isSilent
      ? []
      : [{ key: `savings ${savings.key}`, sentence: savings.sentence }]

  const isTold = ({ key }: Due): boolean => told.includes(`${mark}${key}`)
  const fresh = <T extends Due>(all: readonly T[]): readonly T[] => all.filter((one) => !isTold(one))
  const begin = fresh(ready).map(({ item }) => item)
  const sentences = [
    ...fresh(reports).map(({ name, round }) => dueTexts.unjudged(name, round)),
    ...fresh(entries).map(({ entry, why }) => dueTexts.entry(entry.id, why, asOneLine(entry.text))),
    ...(begin.length === 0 ? [] : [dueTexts.ready(begin)]),
    ...fresh(accepted).map(({ sentence }) => sentence),
    ...fresh(sentBack).map(({ item, name }) => dueTexts.sentBack(item, name)),
    ...fresh(asking).map((one) => dueTexts.question(one.id, one.agent, one.hasEnded)),
    ...fresh(unasked).map(() => dueTexts.unasked(open.length)),
    ...fresh(saving).map(({ sentence }) => sentence),
  ]
  const due: readonly Due[] = [...reports, ...entries, ...ready, ...accepted, ...sentBack, ...asking, ...unasked, ...saving]
  return {
    line: sentences.length === 0 ? null : [dueTexts.opening, ...sentences].join(' '),
    told: [...told.filter((key) => !key.startsWith(mark)), ...due.map(({ key }) => `${mark}${key}`)],
    closes: entries
      .filter((one) => isTold(one) && (one.entry.trigger === 'reset' || one.entry.trigger === 'go-on'))
      .filter(({ entry }) => entry.kind === 'dispatch' && !isClosedByStart(entry))
      .map(({ entry }) => entry.id),
    savings,
  }
}

/** What of the work has a next step: a report to judge, one that was judged, and an item that can begin. */
export function findSteps(facts: DueFacts) {
  const reports = findUnjudged(facts)
  const { accepted, sentBack } = findJudged(facts, reports)
  const ready = findReady(facts, new Set([...reports, ...sentBack].map(({ item }) => item)))
  return { reports, accepted, sentBack, ready }
}

/** What an agent goes out for as soon as the week lets one start. */
export interface Waiting {
  readonly entries: readonly LedgerEntry[]
  /** The ids of the items that can begin. */
  readonly items: readonly string[]
}

/**
 * The starts that wait for the week or, silent while it holds, for a free place or since the person's stop was lifted, and
 * the items that can begin.
 */
export function findWaiting(facts: Omit<DueFacts, 'isWeekHeld'>): Waiting {
  const isLifted = facts.session.stoppedAt === null
  return {
    entries: facts.entries.filter(
      ({ trigger }) => trigger === 'reset' || trigger === 'slot' || (isLifted && trigger === 'go-on'),
    ),
    items: findSteps({ ...facts, isWeekHeld: false }).ready.map(({ item }) => item),
  }
}

const roundOf = ({ rounds = 1 }: Helper): number => rounds
const hasReport = ({ filed }: Pick<DueFacts, 'filed'>, name: string, round: number): boolean =>
  filed.includes(`${name}.${String(round)}.json`)
const hasEnded = ({ helpers, running }: DueFacts, name: string): boolean =>
  helpers.some((one) => one.name === name) && !running.includes(name)

/**
 * Of each agent of this session that has ended, the newest report above the last round that was judged, as `judge` finds
 * it: a round can end without a report behind one nobody judged, and a judgement takes in the rounds before it.
 */
export function findUnjudged(facts: Pick<DueFacts, 'session' | 'helpers' | 'running' | 'filed' | 'log'>) {
  const { session, helpers, running, log } = facts
  if (log === null) return []
  return helpers.flatMap((helper) => {
    const { name, item = null } = helper
    if (helper.session !== session.name || running.includes(name)) return []
    const judged = log.map((line) => (isOfKind(line, 'judged') && line.agent === name ? line.round : 0))
    const last = Math.max(0, ...judged)
    let round = roundOf(helper)
    while (round > last && !hasReport(facts, name, round)) round -= 1
    return round > last ? [{ key: `report ${name} ${String(round)}`, name, round, item }] : []
  })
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
  const { isWeekHeld, running, plan, helpers } = facts
  if (trigger === 'reset') return isWeekHeld ? null : dueTexts.weekFree
  // The lift of the stop names it too, and the turn may have ended before it went out.
  if (trigger === 'go-on') return isWeekHeld ? null : dueTexts.wentOn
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
  const isReported = hasReport(facts, name, roundOf(agent)) && agent.state !== 'ended'
  return isReported ? dueTexts.reported(name) : dueTexts.unreported(name)
}

/** A judgement of the log, with the agent it is about. */
interface Judgement {
  readonly agent: Helper
  readonly round: number
  readonly verdict: 'accepted' | 'sent-back'
  readonly at: string
  /** Whether its agent began another round since, or its work landed or was given up. */
  readonly isOver: boolean
  /** Whether its agent was judged once more since. */
  readonly isReplaced: boolean
  /** Whether its item landed since, the coordinator's own change among the landings. */
  readonly isMended: boolean
}

/** Every judgement of the log, in its order. */
function readJudgements({ helpers, log }: DueFacts): readonly Judgement[] {
  return (log ?? []).flatMap((line, index, all) => {
    if (!isOfKind(line, 'judged')) return []
    const { round, verdict, at } = line
    const agent = helpers.find(({ name }) => name === line.agent)
    if (agent === undefined) return []
    const since = all.slice(index + 1)
    const isEnd = (later: LogLine): boolean =>
      (isOfKind(later, 'landed') || isOfKind(later, 'discarded')) && later.agent === agent.name
    return [
      {
        ...{ agent, round, verdict, at },
        isOver: roundOf(agent) > round || since.some(isEnd),
        isReplaced: since.some((later) => isOfKind(later, 'judged') && later.agent === agent.name),
        isMended: since.some((later) => isOfKind(later, 'landed') && later.item !== null && later.item === agent.item),
      },
    ]
  })
}

/**
 * The items whose judged report still waits for its next step: the landing of a writer's accepted one, once no agent is
 * at work on the item and what its readers reported is judged, and a report that was sent back until an agent has taken it
 * up. While the person's stop stands all are silent. `reports` are the unjudged ones.
 */
function findJudged(facts: DueFacts, reports: readonly { readonly item: string | null }[]) {
  const { session, plan, helpers, running, unlanded, entries, orders, log } = facts
  const judged = session.stoppedAt === null ? readJudgements(facts) : []
  const open = (plan?.items ?? []).filter(({ dropped }) => dropped === undefined)
  const isAtWork = (id: string): boolean => helpers.some(({ item, name }) => item === id && running.includes(name))
  const waits = (name: string, held: string): boolean =>
    entries.some(({ kind, agent }) => kind === held && agent === name)
  const recordOf = (name: string): Helper | undefined => helpers.find((one) => one.name === name)
  // An order alone says nothing: it may have been written and never sent out.
  const isOut = (name: string): boolean => recordOf(name) !== undefined || waits(name, 'dispatch')

  const sentBack = open.flatMap(({ id }) => {
    const last = judged.findLast(
      ({ agent, verdict, isOver, isReplaced, isMended }) =>
        agent.item === id && verdict === 'sent-back' && !isOver && !isReplaced && !isMended,
    )
    if (last === undefined) return []
    const { name } = last.agent
    const isLater = (order: string): boolean =>
      waits(order, 'dispatch') || Date.parse(recordOf(order)?.dispatchedAt ?? '') >= Date.parse(last.at)
    const isTakenUp =
      isAtWork(id) ||
      orders.some((order) => order.item === id && order.name !== name && isLater(order.name)) ||
      waits(name, 'message')
    return isTakenUp ? [] : [{ key: `sent-back ${id} ${name} ${String(last.round)}`, item: id, name }]
  })
  const accepted = open.flatMap(({ id }) => {
    const work = session.stoppedAt === null ? acceptedOf(id, { helpers, log: log ?? [] }) : null
    if (work === null) return []
    const { name } = work.agent
    const isTakenUp =
      isAtWork(id) ||
      [...reports, ...sentBack].some((one) => one.item === id) ||
      orders.some((order) => order.succeeds === name && isOut(order.name)) ||
      waits(name, 'message')
    if (isTakenUp || unlanded?.some((one) => one.name === name) !== true) return []
    const step = landingOf(id, work, facts)
    return step === null ? [] : [step]
  })
  return { accepted, sentBack }
}

/**
 * What is to be done with the accepted work of an item: it is merged, or first something is settled that keeps it back. That
 * is each important finding of the item's agents, an id not met among them, that is the coordinator's still and that this
 * landing would not close as fixed. `null` where only the person's answer to one is waited for, which is named by itself.
 */
function landingOf(item: string, { agent, round }: NonNullable<ReturnType<typeof acceptedOf>>, facts: DueFacts) {
  const { helpers, entries, given, log } = facts
  const { name } = agent
  const again = log?.findLast((line) => line.kind === 'messaged' && line.agent === name && line.round === round)
  const begun = Date.parse(again?.at ?? agent.dispatchedAt ?? '')
  const agents = helpers.filter((one) => one.item === item).map((one) => one.name)
  const isGiven = ({ id }: LedgerEntry): boolean => {
    const to = given.get(id)
    return to !== undefined && (to.item !== item || Date.parse(to.at) < begun)
  }
  const open = entries.filter(
    (entry) => entry.class === 'important' && agents.includes(entry.from?.split(' ')[0] ?? '') && !isGiven(entry),
  )
  const ids = open.filter(({ kind, holder }) => kind === 'finding' && holder === 'coordinator').map(({ id }) => id)
  const state = `${item} ${name} ${String(round)}`
  if (ids.length > 0) return { key: `kept ${state} ${ids.join(' ')}`, sentence: dueTexts.kept(item, name, ids) }
  if (open.some(({ kind }) => kind === 'question')) return null
  // The program files the last text of an agent that ended without the call.
  const isText = agent.state === 'ended'
  return {
    key: `accepted ${state}`,
    sentence: isText ? dueTexts.acceptedText(item, name, round) : dueTexts.accepted(item, name),
  }
}

/**
 * The items an agent can be sent out for, but those in `others`, whose report is still to be judged or was sent back. None
 * while new agents are held: by the person's stop, by the week, or where a dispatch waits for a free place. One whose every
 * requirement belongs to a session still to come is that session's to build. What an ended one left open is this one's. One
 * whose every requirement is shown to hold, was left out or is a step of the person's own has nothing for an agent. Without
 * the log nobody knows whose report is accepted, and without the work's record what is left, so then none is named either.
 */
function findReady(
  { work, session, isWeekHeld, plan, helpers, unlanded, entries, log, orders }: DueFacts,
  others: ReadonlySet<string | null>,
) {
  const waiting = entries.filter(({ kind }) => kind === 'dispatch')
  const isFull = waiting.some(({ trigger }) => trigger === 'slot')
  if (session.stoppedAt !== null || isWeekHeld || isFull) return []
  if (work === null || plan === null || unlanded === null || log === null) return []
  const claimed = entries.filter(({ kind }) => kind === 'claim').map(({ text }) => text)
  // One whose dispatch waits, or a message to its agent, is named by that entry.
  const starts = entries.filter(({ kind }) => kind === 'dispatch' || kind === 'message')
  const held = orders.filter(({ name }) => starts.some(({ agent }) => agent === name)).map(({ item }) => item)
  const idle = idleItems(plan, { work, helpers, log })
  const begun = [session, ...work.sessions].map(({ name }) => name)
  const known = new Map((plan.requirements ?? []).map((one) => [one.id, one]))
  /**
   * Evidence without a landing is taken only where nothing has to land, so such a one is shown to hold, as `proofOf` in
   * `mod/core/requirement-table.ts` has it: by the kind the plan names alone. That the person took back what they said of
   * a look is not known here.
   */
  const isOwed = (id: string): boolean => {
    const one = known.get(id)
    if (one === undefined) return true
    const isShown =
      one.evidence?.some(({ landing, kind }) => landing === null && (one.kind === undefined || kind === one.kind)) === true
    return begun.includes(one.session ?? session.name) && !isElsewhere(one, begun) && !isShown
  }
  const isOwn = ({ requirements }: PlannedItem): boolean => requirements.length === 0 || requirements.some(isOwed)
  return readyItems(plan, unlanded, claimed)
    .filter((item) => !others.has(item.id) && !held.includes(item.id) && !idle.has(item.id) && isOwn(item))
    .map(({ id, after = [] }) => ({ key: `ready ${[id, ...after].join(' ')}`, item: id }))
}
