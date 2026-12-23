// The state of each requirement, worked out from the plan each time it is asked for and stored nowhere.
import type { Plan, PlannedItem, Session } from './records.ts'

/** The first four close a requirement. `built` is one whose item has landed and that nothing has shown to hold since. */
export type RequirementState = 'dropped' | 'amended' | 'carried' | 'proven' | 'built' | 'open'

/** `items` are those of its plan, and `sessions` those its work has opened. */
export function stateOf(
  requirement: NonNullable<Plan['requirements']>[number],
  items: readonly PlannedItem[],
  sessions: readonly Session[],
): RequirementState {
  const { id, kind, carried, dropped, notBuilt, evidence = [] } = requirement
  if (dropped !== undefined) return 'dropped'
  if (notBuilt !== undefined) return 'amended'
  // A session that has begun owes what was carried to it.
  if (carried !== undefined && !sessions.some(({ name }) => name === carried.holder)) return 'carried'
  const landed = items.find(({ requirements }) => requirements.includes(id))?.landed ?? null
  // Evidence counts for its own landing alone, and one of another kind than the plan names proves nothing by itself.
  const isProven = evidence.some((one) => one.landing === landed && (kind === undefined || one.kind === kind))
  if (isProven) return 'proven'
  return landed === null ? 'open' : 'built'
}
