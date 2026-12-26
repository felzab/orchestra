// Which items of the plan an agent can be sent out for now.
import { goesIntoGit, isDeclared, isDrafts } from './declared.ts'
import { isStage, partsOf } from './readers.ts'
import {
  type Helper,
  isOfKind,
  type LogLine,
  type Plan,
  type PlannedItem,
  type PlannedRequirement,
  type ProofKind,
  type Ruling,
  type Work,
} from './records.ts'
import { standingRulings } from './sources.ts'

/**
 * The items that can begin, in the plan's order: each that is work and is not over, whose every item in `after` is over, by
 * its landing, as `isDone` says though nothing of it lands, by its study's accepted report, or since it was
 * given up, which no agent has, and none of whose paths is claimed. `helpers` are the agents `unlandedAgents` in `mod/io/unlanded-agents.ts` gives, and no others: a record alone does
 * not say that its agent's work was given up or that there is none. `claimed` are the paths the open claims of the ledger
 * name, from the repository's root. `sent` are all agents and what was judged of them.
 */
export function readyItems(
  plan: Plan,
  helpers: readonly Helper[],
  claimed: readonly string[],
  sent: Pick<Sent, 'helpers' | 'log'>,
  isDone: (item: PlannedItem) => boolean,
): readonly PlannedItem[] {
  const { items = [] } = plan
  const isOver = (one: PlannedItem): boolean =>
    one.landed !== undefined || one.dropped !== undefined || isDone(one) || isLearned(one, sent)
  const over = new Set(items.filter(isOver).map(({ id }) => id))
  const taken = new Set(helpers.map(({ item }) => item))
  return items.filter(
    (one) =>
      !isStage(one) &&
      !over.has(one.id) &&
      (one.after ?? []).every((id) => over.has(id)) &&
      !taken.has(one.id) &&
      !claimed.some((path) => isDeclared(one, path)),
  )
}

// A study made for an item that holds a requirement leaves that still to be built.
const isStudied = ({ id, requirements }: PlannedItem, sent: Pick<Sent, 'helpers' | 'log'>): boolean =>
  requirements.length === 0 && acceptedOf(id, sent, isStudy) !== null

/** Whether the item is done with the accepted report of its study, since nothing of it lands. */
export const isLearned = (item: PlannedItem, sent: Pick<Sent, 'helpers' | 'log'>): boolean => !goesIntoGit(item) && isStudied(item, sent)

/** What is known of a work and its agents. */
export interface Sent {
  readonly work: Pick<Work, 'kind' | 'sessions'>
  /** The record of each agent. */
  readonly helpers: readonly Helper[]
  readonly log: readonly LogLine[]
}

/**
 * The items no agent is to be sent out for though `readyItems` may give them: each whose writer's report is accepted, since
 * its work is to be landed or was put in place without a landing, each study whose report is accepted, each of which
 * nothing is left to build, and each that an agent was sent out for and of which nothing ever lands, as one without paths
 * and any in a review. An order alone is no such agent: it may never have gone out. An item that is no part of the work is
 * idle too, as each one of the plan whose files `review` has cut as a part.
 */
export function idleItems(plan: Plan, sent: Sent): ReadonlySet<string> {
  const { kind, sessions } = sent.work
  const begun = sessions.map(({ name }) => name)
  const parts = partsOf(plan, kind)
  const isRead = ({ id, paths }: PlannedItem): boolean =>
    (paths.length === 0 || kind === 'review') && sent.helpers.some(({ item }) => item === id)
  const isIdle = (item: PlannedItem): boolean =>
    !parts.includes(item) || acceptedOf(item.id, sent) !== null || isStudied(item, sent) || isRead(item) || hasNothingLeft(item, plan, begun)
  return new Set((plan.items ?? []).filter(isIdle).map(({ id }) => id))
}

/**
 * Whether the item holds requirements and each was dropped, is not built or was carried to somebody else. `begun` are the
 * names of the sessions that have begun, since such a one owes what was carried to it.
 */
export function hasNothingLeft({ requirements: ids }: PlannedItem, { requirements = [] }: Plan, begun: readonly string[]): boolean {
  const held = requirements.filter(({ id }) => ids.includes(id))
  return held.length > 0 && held.every((one) => isElsewhere(one, begun))
}

/**
 * Whether what an agent built of the item is to be given up: none of it was merged yet, and each requirement of it was left
 * out since. One that was passed on may still need what was built.
 */
export function isUnwanted({ landed, requirements: ids }: PlannedItem, { requirements = [] }: Plan): boolean {
  const held = requirements.filter(({ id }) => ids.includes(id))
  return landed === undefined && held.length > 0 && held.every(({ dropped, notBuilt }) => dropped !== undefined || notBuilt !== undefined)
}

/** Whether the item is this session's: one of its requirements is, or none names a session. */
export function isOfSession({ requirements = [] }: Plan, item: PlannedItem, session: string): boolean {
  const owners = requirements.filter(({ id }) => item.requirements.includes(id)).flatMap((one) => one.session ?? [])
  return owners.length === 0 || owners.includes(session)
}

/** Whether nobody has to build this requirement here any more. `begun` is as `hasNothingLeft` takes it. */
export const isElsewhere = (
  { dropped, notBuilt, carried }: PlannedRequirement,
  begun: readonly string[],
): boolean =>
  dropped !== undefined || notBuilt !== undefined || (carried !== undefined && !begun.includes(carried.holder))

/** Whether evidence of this kind shows a requirement on this item: of the kind the plan names, or on drafts the person's look too. */
export const showsIt = (given: ProofKind, { kind }: PlannedRequirement, item: PlannedItem | undefined): boolean =>
  kind === undefined || given === kind || (given === 'look' && item !== undefined && isDrafts(item))

type Evidence = NonNullable<PlannedRequirement['evidence']>[number]

/** Whether the evidence counts still: a look does for as long as the person's word it names, by `rulings`, where those are known. */
const counts = ({ kind, what }: Evidence, rulings: readonly Ruling[] | undefined): boolean =>
  kind !== 'look' || rulings === undefined || standingRulings(rulings).some(({ numbers }) => numbers.some((number) => what === `ruling ${String(number)}`))

/**
 * Whether the item holds drafts and each requirement of it that is wanted here was shown to hold, by which the item is done.
 * `rulings` is as `counts` takes it.
 */
export function hasShownDrafts(item: PlannedItem, { requirements = [] }: Plan, rulings?: readonly Ruling[]): boolean {
  const held = requirements.filter(({ id }) => item.requirements.includes(id))
  const isShown = (one: PlannedRequirement): boolean =>
    isElsewhere(one, []) || one.evidence?.some((given) => showsIt(given.kind, one, item) && counts(given, rulings)) === true
  return isDrafts(item) && held.length > 0 && held.every(isShown)
}

const isWriter = ({ type }: Helper): boolean => type === 'orchestra:writer'
const isStudy = ({ job }: Helper): boolean => job === 'research'

/**
 * Whether the item is over though nothing of it lands: its drafts were shown to hold, or each requirement of it was left out,
 * passed on to somebody outside the plan's sessions, or shown to hold on an item of which nothing is `isToLand`. `begun` is
 * as `hasNothingLeft` takes it, and `rulings` as `counts` does.
 */
export function isDoneUnlanded(item: PlannedItem, plan: Plan, { begun, isToLand, rulings }: {
  readonly begun: readonly string[]
  readonly isToLand: boolean
  readonly rulings: readonly Ruling[] | undefined
}): boolean {
  const held = (plan.requirements ?? []).filter(({ id }) => item.requirements.includes(id))
  // What a later session is to build is still to come.
  const isLater = ({ carried }: PlannedRequirement): boolean => plan.sessions.some(({ name }) => name === carried?.holder)
  const isOver = held.length > 0 && held.every((one) => (isElsewhere(one, begun) && !isLater(one)) || (!isToLand && isShownUnlanded(one, rulings)))
  return hasShownDrafts(item, plan, rulings) || isOver
}

/** Whether evidence without a landing shows the requirement, by the kind the plan names alone. */
export const isShownUnlanded = ({ kind: asked, evidence = [] }: PlannedRequirement, rulings: readonly Ruling[] | undefined): boolean =>
  evidence.some((one) => one.landing === null && (asked === undefined || one.kind === asked) && counts(one, rulings))

/**
 * The writer of this item whose report is accepted, or another agent that `isMeant` names, with that report's round. `null`
 * where the last one judged was sent back, and where its agent began another round since or its work landed or was given
 * up: after a landing that was undone the item is to be built anew.
 */
export function acceptedOf(
  item: string,
  { helpers, log }: Pick<Sent, 'helpers' | 'log'>,
  isMeant = isWriter,
): { readonly agent: Helper; readonly round: number } | null {
  const meant = helpers.filter((one) => one.item === item && isMeant(one))
  const last = log.findLastIndex((line) => isOfKind(line, 'judged') && meant.some(({ name }) => name === line.agent))
  const judged = log[last]
  if (judged === undefined || !isOfKind(judged, 'judged') || judged.verdict !== 'accepted') return null
  const isEnd = (later: LogLine): boolean =>
    (isOfKind(later, 'landed') || isOfKind(later, 'discarded')) && later.agent === judged.agent
  const agent = meant.find(({ name }) => name === judged.agent)
  if (agent === undefined || (agent.rounds ?? 1) > judged.round || log.slice(last + 1).some(isEnd)) return null
  return { agent, round: judged.round }
}
