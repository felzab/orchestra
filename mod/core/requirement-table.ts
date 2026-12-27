// The state of each requirement, worked out from the plan each time it is asked for and stored nowhere.
import { goesIntoGit } from './declared.ts'
import { findOpenSession } from './holder.ts'
import { isPlanning } from './names.ts'
import { partsOf } from './readers.ts'
import { showsIt } from './ready.ts'
import type { Amendment, LedgerEntry, Plan, PlannedItem, Ruling, Work } from './records.ts'
import { standingRulings } from './sources.ts'

/** The first four close a requirement. `built` is one whose item has landed and that nothing has shown to hold since. */
export type RequirementState = 'dropped' | 'amended' | 'carried' | 'proven' | 'built' | 'open'

type Requirement = NonNullable<Plan['requirements']>[number]
type Evidence = NonNullable<Requirement['evidence']>[number]

/**
 * The open step of the person's that is the last one of this requirement. Where it is proven, all but that step was shown.
 */
export const stepOfPerson = (id: string, open: readonly LedgerEntry[]): LedgerEntry | undefined =>
  open.find(({ kind, holder, requirement }) => kind === 'step' && holder === 'person' && requirement === id)

/** Everything a state is judged by. */
export interface TableFacts {
  readonly plan: Plan
  readonly work: Work
  readonly amendments: readonly Amendment[]
  readonly rulings: readonly Ruling[]
}

/**
 * What an amendment changed the words of may have landed by the old ones, so it is open until it is shown to hold. What was
 * handed on as not met is open until its item lands again.
 */
function stateOf(requirement: Requirement, facts: TableFacts): RequirementState {
  const { id, carried, dropped, notBuilt } = requirement
  const { plan, work, amendments } = facts
  if (dropped !== undefined) return 'dropped'
  if (notBuilt !== undefined) return 'amended'
  // A session that has begun owes what was carried to it.
  if (carried !== undefined && !work.sessions.some(({ name }) => name === carried.holder)) return 'carried'
  if (proofOf(requirement, facts) !== undefined) return 'proven'
  const landing = landingOf(id, plan)
  return landing === null || landing === carried?.unmet || newWords(id, amendments) !== undefined ? 'open' : 'built'
}

const itemOf = (id: string, { items = [] }: Plan): PlannedItem | undefined =>
  items.find(({ requirements }) => requirements.includes(id))

export const landingOf = (id: string, plan: Plan): string | null => itemOf(id, plan)?.landed ?? null

type Planned = Pick<TableFacts, 'plan' | 'work'>

/**
 * Whether anything of the item lands where the session has a branch: it goes into Git, and it has landed or is a part of the
 * work. What a review read is none any more once its session goes on to repair what it found.
 */
export const isBuilt = (item: PlannedItem, { plan, work }: Planned): boolean =>
  goesIntoGit(item) && (item.landed !== undefined || partsOf(plan, work.kind).includes(item))

/** Whether its item has to land before anything shows that it holds. */
export function hasToLand(requirement: Requirement, item: PlannedItem | undefined, facts: Planned): boolean {
  const owner = ownerOf(requirement, facts.work)
  const branch = facts.work.sessions.find(({ name }) => name === owner)?.branch ?? null
  return branch !== null && item !== undefined && isBuilt(item, facts)
}

/** Whether what ran ended with 0, which stands in front of what it answered. */
const isSuccess = ({ kind, result }: Evidence): boolean => kind !== 'reading' && kind !== 'look' && /^0(?::|$)/.test(result)

/**
 * The newest evidence that proves it, and of what ran the newest that ended with 0, since a wrong use that was refused as it
 * should be can stand behind it. Evidence counts for its own landing alone, and one of another kind than the plan names
 * proves nothing by itself, but for a look at drafts. A look counts for as long as the person's word it names does.
 */
function proofOf(requirement: Requirement, facts: TableFacts): Evidence | undefined {
  const { plan, amendments, rulings } = facts
  const { id, statement, evidence = [] } = requirement
  // `amend` was cut off before the plan had the new words, so what stands there showed the old ones.
  if ((newWords(id, amendments) ?? statement) !== statement) return undefined
  const landing = landingOf(id, plan)
  const item = itemOf(id, plan)
  if (landing === null && hasToLand(requirement, item, facts)) return undefined
  const looks = standingRulings(rulings).flatMap(({ numbers }) => numbers.map((number) => `ruling ${String(number)}`))
  const counting = evidence.filter(
    (one) =>
      one.landing === landing &&
      showsIt(one.kind, requirement, item) &&
      (one.kind !== 'look' || looks.includes(one.what)),
  )
  return counting.findLast(isSuccess) ?? counting.at(-1)
}

/** The requirements of an item that something showed to hold before its last landing and nothing has since. */
export const toProveAgain = (rows: readonly TableRow[], item: string): readonly string[] =>
  rows.flatMap(({ item: own, isDue, requirement: { id, kind, evidence = [] } }) =>
    own === item && isDue && evidence.some((one) => one.kind === kind) ? [id] : [],
  )

/** What the last amendment that changed its statement or its proof made of the statement, where one did. */
export const newWords = (id: string, amendments: readonly Amendment[]): string | undefined =>
  amendments
    .flatMap(({ changes }) => changes)
    .findLast(({ requirement, planned, built }) => requirement === id && planned !== null && built !== null)?.built
    ?.statement

/**
 * The session that owns a requirement. One that names none, as in a work of a single session, is the open session's or
 * the last one's, and nobody's where that session plans for others.
 */
function ownerOf({ session }: Requirement, work: Work): string | null {
  if (session !== undefined) return session
  const own = (findOpenSession(work) ?? work.sessions.at(-1))?.name ?? null
  return own !== null && isPlanning(work, own) ? null : own
}

/** One line of the requirement table. */
export interface TableRow {
  readonly requirement: Requirement
  readonly state: RequirementState
  readonly item: string | null
  readonly session: string | null
  /** Whether it is open and its session has not begun, which cuts its work into items only then. */
  readonly isAhead: boolean
  /** Whether it was passed on to a session of the plan. */
  readonly isToSession: boolean
  /** The newest evidence that proves it, where one does. */
  readonly proof: Evidence | undefined
  /** Whether it is built and not proven, or amended and open again. */
  readonly isDue: boolean
}

export function tableOf(facts: TableFacts): readonly TableRow[] {
  const { plan, work, amendments } = facts
  return (plan.requirements ?? []).map((requirement) => {
    const { id } = requirement
    const state = stateOf(requirement, facts)
    const session = ownerOf(requirement, work)
    return {
      requirement,
      state,
      item: itemOf(id, plan)?.id ?? null,
      session,
      isAhead: state === 'open' && session !== null && !work.sessions.some(({ name }) => name === session),
      isToSession: plan.sessions.some(({ name }) => name === requirement.carried?.holder),
      proof: state === 'proven' ? proofOf(requirement, facts) : undefined,
      isDue: state === 'built' || (state === 'open' && newWords(id, amendments) !== undefined),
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
