// Which items of the plan an agent can be sent out for now.
import type { Helper, Plan, PlannedItem } from './records.ts'

/**
 * The items that can begin, in the plan's order: each that has neither landed nor was given up, whose every item in
 * `after` has landed or was given up, which no agent has, and none of whose paths is claimed.
 *
 * An agent has its item while it is under way, and after that while it bears a branch, since the item would hold its
 * landing otherwise. Its record says neither that its work was given up nor that it left none, so whoever knows that of an
 * agent leaves it out of `helpers`. `claimed` are the paths the open claims of the ledger name, from the repository's root.
 */
export function readyItems(plan: Plan, helpers: readonly Helper[], claimed: readonly string[]): readonly PlannedItem[] {
  const { items = [] } = plan
  const isOver = ({ landed, dropped }: PlannedItem): boolean => landed !== undefined || dropped !== undefined
  const over = new Set(items.filter(isOver).map(({ id }) => id))
  const taken = new Set(helpers.filter(hasWork).map(({ item }) => item))
  return items.filter(
    ({ id, after = [], paths }) =>
      !over.has(id) &&
      after.every((one) => over.has(one)) &&
      !taken.has(id) &&
      !paths.some((path) => claimed.some((claim) => isWithin(claim, path))),
  )
}

const hasWork = ({ state, branch = null }: Helper): boolean =>
  state === 'dispatched' || state === 'running' || branch !== null

/** Whether a claimed file is this path or lies in the folder it names. */
function isWithin(claim: string, path: string): boolean {
  const plain = path.replaceAll('\\', '/').replace(/^(?:\.\/)+|\/+$/g, '')
  return plain === '' || plain === '.' || claim === plain || claim.startsWith(`${plain}/`)
}
