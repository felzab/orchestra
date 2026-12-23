// The state of each requirement, worked out from the plan each time it is asked for and stored nowhere.
import { findOpenSession } from './holder.ts'
import type { Amendment, Plan, PlannedItem, Session, Work } from './records.ts'

/** The first four close a requirement. `built` is one whose item has landed and that nothing has shown to hold since. */
export type RequirementState = 'dropped' | 'amended' | 'carried' | 'proven' | 'built' | 'open'

type Requirement = NonNullable<Plan['requirements']>[number]
type Evidence = NonNullable<Requirement['evidence']>[number]

/**
 * `items` are those of its plan, and `sessions` those its work has opened. `reworded` are the ids whose
 * words an amendment changed: what landed may not do what the new ones say, so such a one is open until it is shown to hold.
 */
export function stateOf(
  requirement: Requirement,
  items: readonly PlannedItem[],
  sessions: readonly Session[],
  reworded: readonly string[] = [],
): RequirementState {
  const { id, carried, dropped, notBuilt } = requirement
  if (dropped !== undefined) return 'dropped'
  if (notBuilt !== undefined) return 'amended'
  // A session that has begun owes what was carried to it.
  if (carried !== undefined && !sessions.some(({ name }) => name === carried.holder)) return 'carried'
  if (proofOf(requirement, items) !== undefined) return 'proven'
  return landingOf(id, items) === null || reworded.includes(id) ? 'open' : 'built'
}

const landingOf = (id: string, items: readonly PlannedItem[]): string | null =>
  items.find(({ requirements }) => requirements.includes(id))?.landed ?? null

/**
 * The newest evidence that proves it. Evidence counts for its own landing alone, and one of another kind than the plan names
 * proves nothing by itself.
 */
function proofOf({ id, kind, evidence = [] }: Requirement, items: readonly PlannedItem[]): Evidence | undefined {
  const landing = landingOf(id, items)
  return evidence.findLast((one) => one.landing === landing && (kind === undefined || one.kind === kind))
}

/** The ids of the requirements whose statement or proof an amendment changed. */
const rewordedIn = (amendments: readonly Amendment[]): readonly string[] =>
  amendments.flatMap(({ changes }) =>
    changes.filter(({ planned, built }) => planned !== null && built !== null).map(({ requirement }) => requirement),
  )

/**
 * The session that owns a requirement. One that names none, as in a work of a single session, is the open session's or
 * the last one's, and nobody's where that session plans for others.
 */
function ownerOf({ session }: Requirement, work: Work): string | null {
  if (session !== undefined) return session
  const own = (findOpenSession(work) ?? work.sessions.at(-1))?.name ?? null
  return own === `${work.name}-plan` ? null : own
}

/** One line of the requirement table. */
export interface TableRow {
  readonly requirement: Requirement
  readonly state: RequirementState
  readonly item: string | null
  readonly session: string | null
  /** The newest evidence that proves it, where one does. */
  readonly proof: Evidence | undefined
  /** Whether it is built and not proven, or amended and open again. */
  readonly isDue: boolean
}

export function tableOf(plan: Plan, work: Work, amendments: readonly Amendment[]): readonly TableRow[] {
  const { requirements = [], items = [] } = plan
  const reworded = rewordedIn(amendments)
  return requirements.map((requirement) => {
    const { id } = requirement
    const state = stateOf(requirement, items, work.sessions, reworded)
    return {
      requirement,
      state,
      item: items.find((item) => item.requirements.includes(id))?.id ?? null,
      session: ownerOf(requirement, work),
      proof: state === 'proven' ? proofOf(requirement, items) : undefined,
      isDue: state === 'built' || (state === 'open' && reworded.includes(id)),
    }
  })
}

/** Those a session that has begun still owes, so that nobody may call the work done. */
export function owedIn(rows: readonly TableRow[], work: Work): readonly TableRow[] {
  const begun = work.sessions.map(({ name }) => name)
  return rows.filter(
    ({ state, session }) => (state === 'open' || state === 'built') && (session === null || begun.includes(session)),
  )
}
