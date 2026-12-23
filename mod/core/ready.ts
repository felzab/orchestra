// Which items of the plan an agent can be sent out for now.
import { isDeclared } from './declared.ts'
import { type Helper, isOfKind, type LogLine, type Plan, type PlannedItem } from './records.ts'

/**
 * The items that can begin, in the plan's order: each that has neither landed nor was given up, whose every item in
 * `after` has landed or was given up, which no agent has, and none of whose paths is claimed. `helpers` are the agents
 * `unlandedAgents` in `mod/io/unlanded-agents.ts` gives, and no others: a record alone does not say that its agent's work
 * was given up or that there is none. `claimed` are the paths the open claims of the ledger name, from the repository's
 * root.
 */
export function readyItems(plan: Plan, helpers: readonly Helper[], claimed: readonly string[]): readonly PlannedItem[] {
  const { items = [] } = plan
  const isOver = ({ landed, dropped }: PlannedItem): boolean => landed !== undefined || dropped !== undefined
  const over = new Set(items.filter(isOver).map(({ id }) => id))
  const taken = new Set(helpers.map(({ item }) => item))
  return items.filter(
    (one) =>
      !over.has(one.id) &&
      (one.after ?? []).every((id) => over.has(id)) &&
      !taken.has(one.id) &&
      !claimed.some((path) => isDeclared(one, path)),
  )
}

/** What is known of the agents of a work. */
export interface Sent {
  /** The record of each. */
  readonly helpers: readonly Helper[]
  readonly log: readonly LogLine[]
  /** The orders written for them. */
  readonly orders: readonly { readonly item: string | null }[]
}

/**
 * The items no agent is to be sent out for though `readyItems` may give them: each whose writer's report is accepted, since
 * its work is to be landed or was put in place without a landing, and each without paths that an order names, since nothing
 * of it ever lands.
 */
export function idleItems({ items = [] }: Plan, sent: Sent): ReadonlySet<string> {
  const isOrdered = (id: string): boolean => sent.orders.some(({ item }) => item === id)
  const isIdle = ({ id, paths }: PlannedItem): boolean => isAccepted(id, sent) || (paths.length === 0 && isOrdered(id))
  return new Set(items.filter(isIdle).map(({ id }) => id))
}

/**
 * Whether the last judged report of this item's writers is accepted, and its agent neither began another round since nor
 * had its work landed or given up. After a landing that was undone the item is to be built anew.
 */
function isAccepted(item: string, { helpers, log }: Sent): boolean {
  const writers = helpers.filter((one) => one.item === item && one.type === 'orchestra:writer')
  const last = log.findLastIndex((line) => isOfKind(line, 'judged') && writers.some(({ name }) => name === line.agent))
  const judged = log[last]
  if (judged === undefined || !isOfKind(judged, 'judged') || judged.verdict !== 'accepted') return false
  const isEnd = (later: LogLine): boolean =>
    (isOfKind(later, 'landed') || isOfKind(later, 'discarded')) && later.agent === judged.agent
  const { rounds = 1 } = writers.find(({ name }) => name === judged.agent) ?? {}
  return rounds <= judged.round && !log.slice(last + 1).some(isEnd)
}
