// What is due at the end of a turn of the main conversation, and the one line that names it.
import { isClosedByStart } from '../text/dispatch.ts'
import { dueTexts } from '../text/due.ts'
import { savingsTexts } from '../text/savings.ts'
import { coveredTexts } from '../text/covered.ts'
import { type Gap, type Group, ideasIn } from './covered.ts'
import { isDeclared } from './declared.ts'
import { isWriter } from './jobs.ts'
import { asOneLine } from './one-line.ts'
import type { OrderFacts } from './order.ts'
import { isAskedPoint, type PlanReading, planReading } from './plan-reading.ts'
import { acceptedOf, hasShownDrafts, idleItems, isDoneUnlanded, isElsewhere, isLearned, isShownUnlanded, isUnwanted, readyItems } from './ready.ts'
import { openParts, type SavingsLook, savingsDue, unanswered } from './savings.ts'
import { isForPerson } from './questions.ts'
import { isChecker, isSimple } from './simple.ts'
import {
  type Helper,
  isOfKind,
  type LedgerEntry,
  type LedgerLine,
  type LogLine,
  openEntries,
  type Plan,
  type PlannedItem,
  type Ruling,
  type Session,
  type Work,
} from './records.ts'
import { findWaste, type WasteSign } from './waste.ts'

/** An open question to the person on what the reader of the requirements found, with the requirements that one named. */
export interface AskedPoint {
  readonly id: string
  readonly requirements: readonly string[]
}

/** Each requirement the text names by its id, and those between the two ends of a range, such as "REQ-4 to REQ-6". */
function requirementsIn(text: string): readonly string[] {
  const ranges = text.matchAll(/\bREQ-([1-9]\d{0,3})\s*(?:to|until|through|-|–)\s*(?:REQ-)?([1-9]\d{0,3})\b/g)
  const between = [...ranges].flatMap(([, from, to]) =>
    Array.from({ length: Math.max(0, Number(to) - Number(from)) }, (_, at) => `REQ-${String(Number(from) + at + 1)}`),
  )
  return [...(text.match(/\bREQ-[1-9]\d*\b/g) ?? []), ...between]
}

/** The words the reader gave it count, which the ledger holds as it was opened, and not those the person is asked in. */
export function askedPoints(lines: readonly LedgerLine[]): readonly AskedPoint[] {
  const asked = openEntries(lines).filter((one) => isForPerson(one) && isAskedPoint(one)).map(({ id }) => id)
  return lines
    .filter((line) => line.event === 'open')
    .filter(({ id }) => asked.includes(id))
    .map(({ id, text }) => ({ id, requirements: requirementsIn(text) }))
}

/** Those of these questions whose answer the item waits for. */
export const askedOf = ({ requirements }: Pick<PlannedItem, 'requirements'>, asked: readonly AskedPoint[]): readonly string[] =>
  asked.filter((one) => one.requirements.some((id) => requirements.includes(id))).map(({ id }) => id)

/**
 * The open items whose drafts the person had approved, by words that count no longer, so that they are work again. None
 * where the rulings could not be read.
 */
export const takenBack = (plan: Plan | null, rulings: readonly Ruling[] | undefined): readonly PlannedItem[] =>
  plan === null || rulings === undefined
    ? []
    : (plan.items ?? []).filter(
        (item) => item.landed === undefined && item.dropped === undefined && hasShownDrafts(item, plan) && !hasShownDrafts(item, plan, rulings),
      )

/** What was read of the work. What could not be read is missing here, and the rest is named all the same. */
export interface DueFacts {
  /** `null` where its record could not be read. */
  readonly work: Pick<Work, 'name' | 'kind' | 'sessions'> | null
  readonly session: Session
  readonly isWeekHeld: boolean
  readonly isAway: boolean
  readonly plan: Plan | null
  readonly helpers: readonly Helper[]
  /** Whether a record of an agent or an order could not be read, so that nobody can tell which readings there were. */
  readonly isShut: boolean
  /** The names of the agents that run. */
  readonly running: readonly string[]
  /** The names of the files in `reports/`. */
  readonly filed: readonly string[]
  /** As `unlandedAgents` gives them, or `null` where git could not say or a record or the ledger could not be read. */
  readonly unlanded: readonly Helper[] | null
  /** The open entries of the ledger. */
  readonly entries: readonly LedgerEntry[]
  /** `null` where a part of it could not be read, since what was judged is then unknown. */
  readonly log: readonly LogLine[] | null
  readonly orders: readonly (Pick<OrderFacts, 'job' | 'item' | 'paths' | 'succeeds' | 'checklists'> & { readonly name: string })[]
  /** Every ruling of the work. Left out where they could not be read, and each look at drafts counts then. */
  readonly rulings?: readonly Ruling[]
  /** The names of the orders that were taken back before anybody started on them. */
  readonly takenBack: readonly string[]
  /** As `askedPoints` gives them. */
  readonly asked: readonly AskedPoint[]
  /**
   * What keeps the accepted work of an item from landing, by the item. Missing where nobody asks for the line, and `null`
   * where it could not be told, so that no landing is named then.
   */
  readonly landings?: ReadonlyMap<string, LandingStand> | null
  /** The changes the coordinator made and recorded itself that nobody read yet, with the commit of the last one. */
  readonly own?: readonly { readonly gap: Gap; readonly by: string }[]
  /** Which fix each agent of the session was last asked to read, by the commit its message names. */
  readonly rereads?: readonly { readonly name: string; readonly commit: string }[]
  /** The entries of the messages that may go by now, of those that waited for the person's word on another round of fixes. */
  readonly rounds?: readonly string[]
  /** The small findings that are left once all else is done, by who mends them together. */
  readonly together?: readonly Group[]
}

/** Small findings that hold an item, and the parts not yet begun that build on what they are about. */
export interface BuiltOn {
  readonly ids: readonly string[]
  /** Those of them that may be an idea nobody asked for, by `ideasIn`, where there are any. */
  readonly optional?: readonly string[]
  readonly parts: readonly string[]
}

/** What the landing of an item's accepted work would be refused for, by the checks of the landing itself. */
export interface LandingStand {
  readonly gap: Gap | null
  /** The open findings that keep it back. */
  readonly holding: readonly LedgerEntry[]
  /** Those of them that are small, or `null` where none is. */
  readonly builtOn: BuiltOn | null
  /** The other open ones that are the coordinator's to decide on, which hold no landing. */
  readonly lesser: readonly LedgerEntry[]
  /** Whether the repair behind its first reading is over, behind which a small finding waits for the one before the end. */
  readonly isMended: boolean
  /** Whether a person sees what the item changes. */
  readonly isSeen: boolean
  /** The sentence of any other check, or of one that could not be asked. */
  readonly reason: string | null
}

/** One thing that is due. `key` holds its state, so that a thing whose state has changed is another one. */
interface Due {
  readonly key: string
}

/** What `toldDue` holds of this line begins so, since the text on the week's stop notes there too. */
const mark = 'due '

/**
 * The line, or `null` where nothing is due that `told` does not hold, what `told` is from then on, the entries to be
 * closed, and what a look at the plan for savings and for signs of waste found, which the caller notes: a sign that is
 * named only once the line went in, since the log then keeps it from being named again. A thing that is not due now, or is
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
  readonly waste: readonly WasteSign[]
} {
  const entries = findCome(facts)
  const { reports, accepted, sentBack, reading, ready, unsent } = findSteps(facts)
  const unread = findUnreadOwn(facts, reports)
  const reopened = findReopened(facts, new Set([...reports, ...accepted, ...sentBack, ...ready].map(({ item }) => item)))
  const questions = facts.entries.filter(({ kind }) => kind === 'question')
  const asking = questions
    .filter(({ id, holder }) => holder === 'coordinator' && reading?.names.includes(id) !== true)
    .map(({ id, agent = '' }) => ({ key: `question ${id}`, id, agent, hasEnded: hasEnded(facts, agent) }))
  const isHeld = facts.isAway || facts.session.stoppedAt !== null
  const open = questions
    .filter(({ holder, askedAt }) => !isHeld && holder === 'person' && askedAt === undefined)
    // Nobody needs an answer on what is gone since, and the next fix or landing closes that question.
    .filter(({ about }) => about?.every((id) => !facts.entries.some((one) => one.id === id)) !== true)
    .map(({ id }) => id)
  // One thing, since the sentence counts them: one that did not fit into a dialog is named again with those that are left.
  const unasked = open.length === 0 ? [] : [{ key: `unasked ${open.join(' ')}` }]
  const isLooked = !facts.isShut && facts.session.stoppedAt === null
  const waste = isLooked ? findWaste(facts) : []
  const signs = waste.flatMap((sign) => (sign.sentence === null ? [] : [{ key: `waste ${sign.job ?? sign.sign}`, sentence: sign.sentence, sign }]))
  // One thing too: what is left of the proposals is named again once some of them were answered.
  const proposals = isLooked ? unanswered(facts.entries).map(({ id }) => id) : []
  const proposed = proposals.length === 0 ? [] : [{ key: `proposed ${proposals.join(' ')}` }]
  // Its reader goes out beside the agents that build, so not before the reading that comes ahead of them.
  const savings = facts.isShut || reading !== null ? null : savingsDue(facts)
  // Each reader is an agent, so it is named only once one may start.
  const isSilent = facts.isWeekHeld || facts.session.stoppedAt !== null
  const saving =
    savings === null || savings.sentence === null || isSilent
      ? []
      : [{ key: `savings ${savings.key}`, sentence: savings.sentence }]
  const requirements = nameReading(facts, reading)

  const { together = [], session } = facts
  const alone = isSilent ? [] : findAlone(facts, ready.length > 0)
  const groups = isSilent || together.length === 0 ? [] : [{ key: `together ${together.flatMap(({ ids }) => ids).join(' ')}` }]

  const isTold = ({ key }: Due): boolean => told.includes(`${mark}${key}`)
  const fresh = <T extends Due>(all: readonly T[]): readonly T[] => all.filter((one) => !isTold(one))
  const begin = fresh(ready).map(({ item }) => item)
  const sentences = [
    ...fresh(reports).map(({ name, round }) => dueTexts.unjudged(name, round)),
    ...fresh(entries).map(({ entry, why }) => dueTexts.entry(entry.id, why, asOneLine(entry.text))),
    ...fresh(requirements).map(({ sentence }) => sentence),
    ...(begin.length === 0 ? [] : [dueTexts.ready(begin)]),
    ...fresh(unsent).map(({ name, items }) => dueTexts.unsent(name, items)),
    ...fresh([...accepted, ...unread]).map(({ sentence }) => sentence),
    ...fresh(groups).map(() => coveredTexts.together(together, session.way !== 'quick')),
    ...fresh(sentBack).map(({ item, name }) => dueTexts.sentBack(item, name)),
    ...fresh(reopened).map(({ item }) => dueTexts.reopened(item)),
    ...fresh(asking).map((one) => dueTexts.question(one.id, one.agent, one.hasEnded)),
    ...fresh(unasked).map(() => dueTexts.unasked(open.length)),
    ...fresh(saving).map(({ sentence }) => sentence),
    ...fresh(proposed).map(() => savingsTexts.unanswered(proposals)),
    ...fresh(signs).map(({ sentence }) => sentence),
    // What can begin is named by that sentence the first time.
    ...(begin.length > 0 ? [] : fresh(alone)).map(() => dueTexts.alone),
  ]
  const due: readonly Due[] = [...reports, ...entries, ...requirements, ...ready, ...unsent, ...accepted, ...unread, ...groups, ...sentBack, ...reopened, ...asking, ...unasked, ...saving, ...proposed, ...signs, ...alone]
  return {
    line: sentences.length === 0 ? null : [dueTexts.opening, ...sentences].join(' '),
    told: [...told.filter((key) => !key.startsWith(mark)), ...due.map(({ key }) => `${mark}${key}`)],
    closes: entries
      .filter((one) => isTold(one) && (one.entry.trigger === 'reset' || one.entry.trigger === 'go-on'))
      .filter(({ entry }) => entry.kind === 'dispatch' && !isClosedByStart(entry))
      .map(({ entry }) => entry.id),
    savings,
    waste: [...waste.filter(({ sentence }) => sentence === null), ...fresh(signs).map(({ sign }) => sign)],
  }
}

/**
 * A work without a plan, or one with a part that can begin or with none left to build, that is left lying while the person
 * is away: nobody runs whose end would wake the conversation. It is due anew with each word by which they leave.
 */
function findAlone({ work, session, plan, isAway, helpers, running, log }: Omit<DueFacts, 'isWeekHeld'>, canBegin = false): readonly Due[] {
  if (work === null || session.end !== null || !isAway || running.length > 0 || log === null) return []
  const isBuilt = plan?.items !== undefined && plan.items.length > 0 && openParts(plan, { work, session, helpers, log }).length === 0
  if (!canBegin && !isBuilt && !isSimple(work, plan)) return []
  return [{ key: `alone ${String(log.filter((line) => isOfKind(line, 'away') && line.isOn).length)}` }]
}

/**
 * What of the work has a next step: a report to judge, one that was judged, the reading of the requirements before anybody
 * builds, and an item that can begin or an order that keeps one back, of which there are none before that reading.
 */
export function findSteps(facts: DueFacts) {
  const reports = findUnjudged(facts)
  const { accepted, sentBack } = findJudged(facts, reports)
  const reading = planReading(facts, reports.map(({ name }) => name))
  const { ready, unsent, waiting } = findReady(facts, new Set([...reports, ...sentBack].map(({ item }) => item)))
  return { reports, accepted, sentBack, reading, ...(reading === null ? { ready, unsent, waiting } : { ready: [], unsent: [], waiting: [] }) }
}

/** The step of the reading of the requirements that can be taken now, or none: the week holds back an order alone. */
export function nameReading({ session, isWeekHeld }: Pick<DueFacts, 'session' | 'isWeekHeld'>, reading: PlanReading | null) {
  if (reading === null || reading.sentence === null || session.stoppedAt !== null || (reading.isOrderDue && isWeekHeld)) return []
  return [{ key: `requirements ${reading.key}`, sentence: reading.sentence }]
}

/** What an agent goes out for as soon as the week lets one start. */
export interface Waiting {
  readonly entries: readonly LedgerEntry[]
  /** The ids of the items that can begin. */
  readonly items: readonly string[]
  /**
   * A sentence for each other thing: the reading of the requirements, an order nobody started on that keeps items back, and
   * the small findings that are left to be mended together.
   */
  readonly others: readonly string[]
}

export const isAnyWaiting = ({ entries, items, others }: Waiting): boolean => entries.length + items.length + others.length > 0

/**
 * The starts that wait for the week or, silent while it holds, for a free place or since the person's stop was lifted, the
 * items that can begin, and what else an agent goes out for. While the week holds the line at a turn's end names none of
 * them, so what is missing here waits until somebody writes. `isReset` adds a work without a plan that lies still, which holds
 * no agent back, and of which whoever left has read already that it goes on then.
 */
export function findWaiting(facts: Omit<DueFacts, 'isWeekHeld'>, isReset = false): Waiting {
  const isLifted = facts.session.stoppedAt === null
  const { reading, ready, unsent } = findSteps({ ...facts, isWeekHeld: false })
  const { together = [], session } = facts
  return {
    entries: facts.entries.filter(
      ({ trigger }) => trigger === 'reset' || trigger === 'slot' || (isLifted && trigger === 'go-on'),
    ),
    items: ready.map(({ item }) => item),
    others: isLifted
      ? [
          ...(reading?.sentence == null ? [] : [reading.sentence]),
          ...unsent.map(({ name, items }) => dueTexts.unsent(name, items)),
          ...(together.length === 0 ? [] : [coveredTexts.together(together, session.way !== 'quick')]),
          ...(isReset ? findAlone(facts) : []).map(() => dueTexts.alone),
        ]
      : [],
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
    // What whoever checked a work without a plan answers is weighed by who built it, and `end` says what is left of it.
    if (isChecker(helper) || helper.session !== session.name || running.includes(name)) return []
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

function whyCome({ id, kind, trigger = '' }: LedgerEntry, facts: DueFacts): string | null {
  const { isWeekHeld, running, plan, helpers, log, session, rulings } = facts
  if (trigger === 'reset') return isWeekHeld ? null : dueTexts.weekFree
  // The lift of the stop names it too, and the turn may have ended before it went out.
  if (trigger === 'go-on') return isWeekHeld ? null : dueTexts.wentOn
  // Where an agent runs, the text at its end names what waits for a free place.
  if (trigger === 'slot') return isWeekHeld || running.length > 0 ? null : dueTexts.slotFree
  if (trigger === 'rounds') return isWeekHeld || facts.rounds?.includes(id) !== true ? null : dueTexts.roundsAnswered
  // `landed:<agent>` on a dispatch or a message is the hold of a landing that runs.
  if (kind !== 'action') return null
  const [event, name = ''] = trigger.split(':')
  if (event === 'landed') {
    const item = plan?.items?.find(({ id }) => id === name)
    if (item?.dropped !== undefined) return dueTexts.dropped(name, asOneLine(item.dropped))
    if (item !== undefined && log !== null && isLearned(item, { helpers, log })) return dueTexts.studied(name)
    if (item === undefined || plan === null) return null
    if (item.landed !== undefined) return dueTexts.landed(name)
    return isDoneUnlanded(item, plan, { begun: begunIn(facts), isToLand: isToLand(item, plan, session), rulings }) ? dueTexts.done(name) : null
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
 * The items whose judged report still waits for its next step: the landing of a writer's accepted one, or that it is given
 * up where nothing of the item is wanted any more, once no agent is at work on the item and what its readers reported is judged, and a report that was sent back until an agent has taken it
 * up. While the person's stop stands all are silent. `reports` are the unjudged ones.
 */
function findJudged(facts: DueFacts, reports: ReturnType<typeof findUnjudged>) {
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
  const accepted = open.flatMap((item) => {
    const { id } = item
    const work = session.stoppedAt === null ? acceptedOf(id, { helpers, log: log ?? [] }) : null
    if (work === null) return []
    const { name } = work.agent
    const isTakenUp =
      isAtWork(id) ||
      [...reports, ...sentBack].some((one) => one.item === id) ||
      orders.some((order) => order.succeeds === name && isOut(order.name)) ||
      waits(name, 'message')
    if (isTakenUp || unlanded?.some((one) => one.name === name) !== true) return []
    if (plan !== null && isUnwanted(item, plan)) {
      return [{ key: `unwanted ${id} ${name}`, sentence: coveredTexts.unwanted(id, name), item: id, name }]
    }
    const step = landingOf(id, work, facts, reports)
    return step === null ? [] : [{ ...step, item: id, name }]
  })
  return { accepted, sentBack }
}

/**
 * What is to be done with the accepted work of an item: it is merged, or first something is done that keeps it back, by what
 * the landing itself would say. `null` where only the person's answer is waited for, which is named by itself, or a reader
 * who is at it.
 */
function landingOf(
  item: string,
  { agent, round }: NonNullable<ReturnType<typeof acceptedOf>>,
  facts: DueFacts,
  reports: ReturnType<typeof findUnjudged>,
) {
  if (facts.landings === null) return null
  const { name } = agent
  const stand = facts.landings?.get(item)
  const { gap = null, holding = [], lesser = [], reason = null } = stand ?? {}
  const state = `${item} ${name} ${String(round)}`
  const isOut = gap !== null && isBeingRead(gap, facts, reports)
  // It was mended already, so its reader says next whether what was found is gone.
  if (gap?.kind === 'changed') return isOut ? null : unreadStep(facts, gap, name, state)
  // One that the person holds and nobody asks them about is named here, since no other line names it.
  const ids = holding.filter((one) => !isForPerson(one)).map(({ id }) => id)
  if (ids.length > 0) return { key: `kept ${state} ${ids.join(' ')}`, sentence: dueTexts.kept(item, name, ids, stand?.builtOn) }
  if (gap !== null) return isOut ? null : unreadStep(facts, gap, name, state)
  if (holding.length > 0) return null
  if (reason !== null) return { key: `held ${state} ${reason}`, sentence: dueTexts.heldBack(item, reason) }
  // The first repair takes in the small ones too, since its writer still knows the work. Behind it they wait for the one
  // before the end, and only the coordinator knows which of them the person is about to see.
  const small = lesser.map(({ id }) => id)
  if (small.length > 0 && stand?.isMended !== true) return { key: `lesser ${state} ${small.join(' ')}`, sentence: dueTexts.lesser(item, name, small, ideasIn(lesser)) }
  if (small.length > 0 && stand?.isSeen === true) return { key: `seen ${state} ${small.join(' ')}`, sentence: dueTexts.seen(item, name, small) }
  // The program files the last text of an agent that ended without the call.
  const isText = agent.state === 'ended'
  return {
    key: `accepted ${state}`,
    sentence: isText ? dueTexts.acceptedText(item, name, round) : dueTexts.accepted(item, name),
  }
}

/** The changes of the coordinator's own that wait for a reader, while nobody is at them. */
function findUnreadOwn(facts: DueFacts, reports: ReturnType<typeof findUnjudged>) {
  if (facts.session.stoppedAt !== null) return []
  return (facts.own ?? []).flatMap(({ gap, by }) =>
    isBeingRead(gap, facts, reports, by) || reports.some(({ item }) => item === gap.item) ? [] : [unreadStep(facts, gap, by, `${gap.item ?? ''} ${by}`)],
  )
}

/**
 * The drafts whose approval was taken back, while nobody is at them, no start for them waits and no other line names their
 * item, as those in `others` do.
 */
function findReopened({ session, plan, rulings, helpers, running, entries, orders }: DueFacts, others: ReadonlySet<string | null>) {
  if (session.stoppedAt !== null) return []
  const starts = entries.filter(({ kind }) => kind === 'dispatch' || kind === 'message').map(({ agent }) => agent)
  const isTakenUp = (id: string): boolean =>
    helpers.some(({ item, name }) => item === id && (running.includes(name) || starts.includes(name))) ||
    orders.some(({ item, name }) => item === id && starts.includes(name))
  return takenBack(plan, rulings).flatMap(({ id }) => (others.has(id) || isTakenUp(id) ? [] : [{ key: `reopened ${id}`, item: id }]))
}

const unreadStep = ({ work }: DueFacts, gap: Gap, by: string, state: string) => ({
  key: `unread ${state} ${gap.kind} ${(gap.kind === 'waits' ? gap.names : gap.kind === 'changed' ? (gap.ids ?? []) : []).join(' ')}`,
  sentence: coveredTexts.gap(gap, { by, isReview: work?.kind === 'review' }),
})

/**
 * Whether an agent is at the reading that is missing, or its report is to be judged, or its start waits, each of which is
 * named by itself. Whoever found a fault on the item may be a reader of all of the session, and once the change has landed
 * and closed it, the message on `commit` alone says who reads that.
 */
function isBeingRead(gap: Gap, { helpers, running, entries, rereads = [] }: DueFacts, reports: ReturnType<typeof findUnjudged>, commit?: string): boolean {
  const readers = [
    ...(gap.kind === 'waits' ? gap.names : []),
    ...helpers.filter((one) => one.item === gap.item).map(({ name }) => name),
    ...entries.filter(({ item }) => item !== undefined && item === gap.item).map(({ from = '' }) => from.split(' ')[0] ?? ''),
    ...rereads.filter((one) => one.commit === commit).map(({ name }) => name),
  ]
  const starts = entries.filter(({ kind }) => kind === 'dispatch' || kind === 'message').map(({ agent }) => agent)
  return readers.some((name) => running.includes(name) || starts.includes(name) || reports.some((one) => one.name === name))
}

/** The sessions that have begun, this one among them. */
const begunIn = ({ work, session }: Pick<DueFacts, 'work' | 'session'>): readonly string[] => [session, ...(work?.sessions ?? [])].map(({ name }) => name)

/** What repairs a review's findings stands behind the parts that were read. Nothing lands for what stood before them. */
function isToLand(item: PlannedItem, { items = [] }: Plan, { branch }: Session): boolean {
  return branch !== null && item.paths.length > 0 && items.indexOf(item) > items.findLastIndex(({ stage }) => stage === 'slice')
}

/**
 * The items an agent can be sent out for, but those in `others`, whose report is still to be judged or was sent back. None
 * while new agents are held: by the person's stop, by the week, or where a dispatch waits for a free place. One whose every
 * requirement belongs to a session still to come is that session's to build. What an ended one left open is this one's. One
 * whose every requirement is shown to hold, was left out or is a step of the person's own has nothing for an agent. Without
 * the log nobody knows whose report is accepted, and without the work's record what is left, so then none is named either.
 *
 * `brief` refuses an item that shares a file with an open order, so of two that share one the first alone is given. `unsent`
 * are the orders nobody started on, of an item that needs none any more, which alone keep others from beginning, and
 * `waiting` the items that wait for the person's answer alone.
 */
function findReady(
  { work, session, isWeekHeld, plan, helpers, unlanded, entries, log, orders, asked, rulings }: DueFacts,
  others: ReadonlySet<string | null>,
) {
  const isFull = entries.filter(({ kind }) => kind === 'dispatch').some(({ trigger }) => trigger === 'slot')
  const none = { ready: [], unsent: [], waiting: [] }
  if (session.stoppedAt !== null || isWeekHeld || isFull) return none
  if (work === null || plan === null || unlanded === null || log === null) return none
  const claimed = entries.filter(({ kind }) => kind === 'claim').map(({ text }) => text)
  // One whose dispatch waits, or a message to its agent, is named by that entry.
  const starts = entries.filter(({ kind }) => kind === 'dispatch' || kind === 'message')
  const held = orders.filter(({ name }) => starts.some(({ agent }) => agent === name)).map(({ item }) => item)
  const idle = idleItems(plan, { work, helpers, log })
  const begun = begunIn({ work, session })
  const known = new Map((plan.requirements ?? []).map((one) => [one.id, one]))
  /**
   * Evidence without a landing shows that it holds where nothing has to land, as `proofOf` in
   * `mod/core/requirement-table.ts` has it. What a review showed stands so still on an item that repairs what was found, and
   * says nothing of the repair.
   */
  const isOwed = (id: string, isLanding: boolean): boolean => {
    const one = known.get(id)
    if (one === undefined) return true
    return begun.includes(one.session ?? session.name) && !isElsewhere(one, begun) && (isLanding || !isShownUnlanded(one, rulings))
  }
  // What a review read, of which nothing lands, is no ready item.
  const isOwn = (item: PlannedItem): boolean =>
    item.requirements.length === 0 || item.requirements.some((id) => isOwed(id, isToLand(item, plan, session)))
  const isOpen = (name: string): boolean => unlanded.some((one) => one.name === name) || !helpers.some((one) => one.name === name)
  // `brief` compares the orders of the writers, and one claims a path only once it writes there.
  const ordered = orders.filter(({ name, job }) => isWriter(job) && isOpen(name))
  const isShared = (item: PlannedItem, { paths }: Pick<PlannedItem, 'paths'>): boolean =>
    paths.some((path) => isDeclared(item, path)) || item.paths.some((path) => isDeclared({ paths }, path))
  const isDone = (item: PlannedItem): boolean => isDoneUnlanded(item, plan, { begun, isToLand: isToLand(item, plan, session), rulings })
  const left = readyItems(plan, unlanded, claimed, { helpers, log }, isDone)
    .filter((item) => !others.has(item.id) && !held.includes(item.id) && !idle.has(item.id) && isOwn(item))
  const isAsked = (item: PlannedItem): boolean => askedOf(item, asked).length > 0
  const free = left
    .filter((item) => !isAsked(item))
    .map((item) => ({ item, takers: ordered.filter((one) => one.item !== item.id && isShared(item, one)) }))
  const ready: PlannedItem[] = []
  for (const { item, takers } of free) if (takers.length === 0 && !ready.some((one) => isShared(item, one))) ready.push(item)

  const isOver = (id: string | null): boolean =>
    plan.items?.some((one) => one.id === id && (one.landed !== undefined || one.dropped !== undefined)) === true ||
    helpers.some(({ item, type }) => item === id && type === 'orchestra:writer')
  const isUnsent = ({ name, item }: (typeof ordered)[number]): boolean =>
    !helpers.some((one) => one.name === name) && !starts.some(({ agent }) => agent === name) && isOver(item)
  const behind = free.filter(({ takers }) => takers.length > 0 && takers.every(isUnsent))
  const unsent = [...new Set(behind.flatMap(({ takers }) => takers.map(({ name }) => name)))].map((name) => {
    const items = behind.filter(({ takers }) => takers.some((one) => one.name === name)).map(({ item }) => item.id)
    return { key: `unsent ${name} ${items.join(' ')}`, name, items }
  })
  return { ready: ready.map(({ id, after = [] }) => ({ key: `ready ${[id, ...after].join(' ')}`, item: id })), unsent, waiting: left.filter(isAsked).map(({ id }) => id) }
}
