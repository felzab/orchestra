// Which items of the plan an agent can be sent out for now.
import { isDeclared } from './declared.ts'
import type { Helper, Plan, PlannedItem } from './records.ts'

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
