// When one agent is to read the requirements before anybody builds from them, and how long that holds every item back.
import { planReadingTexts as texts } from '../text/plan-reading.ts'
import type { DueFacts } from './due.ts'
import { itemsOfSpecification, requirementsItem } from './forecast.ts'
import { type Helper, isOfKind, type LedgerEntry } from './records.ts'
import { hasWriter, partsOfSession, savingsItem } from './savings.ts'

/** The reading of the requirements, for as long as no item can begin for it. */
export interface PlanReading {
  /** Changes with what is due, so that the line at a turn's end names each state once. */
  readonly key: string
  /** The one next step, or `null` where another sentence of the line names it already or an agent is at it. */
  readonly sentence: string | null
  /** Whether an agent is to go out for it, whose order `plan-show` writes. */
  readonly isOrderDue: boolean
  /** The entries that the sentence names. */
  readonly names: readonly string[]
}

type ReadingFacts = Pick<
  DueFacts,
  'work' | 'session' | 'plan' | 'helpers' | 'running' | 'entries' | 'log' | 'orders' | 'takenBack' | 'isShut'
>

/** With one part there is no line of another that could contradict it, and one builder holds them all. */
const fewestParts = 2

export { requirementsItem }

/**
 * Whether this agent read a plan by an order of `plan-show`, which stands on no item of the plan. No other agent takes its
 * work up: where it is still due, `plan-show` writes a new order.
 */
export const isPlanShows = ({ item, session }: Pick<Helper, 'item' | 'session'>): boolean =>
  item === savingsItem(session) || item === requirementsItem(session)

/** Whether the entry is what such a reader found of the requirements of any session. */
export const isPlanPoint = ({ from = '' }: Pick<LedgerEntry, 'from'>): boolean => /^\S+-REQUIREMENTS-/.test(from)

/** Whether the person was asked about it since. */
export const isAskedPoint = (entry: LedgerEntry): boolean => entry.kind === 'question' && isPlanPoint(entry)

/**
 * `null` where nothing is held back: in every session but one at `thorough` with two parts or more, before the first writer
 * who builds, also one whose start waits, and its first landing. A session whose specification somebody has read, as in the
 * plan session, needs no other reader. One that nobody has read yet is read with the requirements, also where one part holds
 * them all.
 *
 * It stands until a report is accepted and each finding and question of it that is the coordinator's is settled or put to
 * the person, or until the order is taken back, which is how it is left out. The number of parts, a writer, a landing and
 * an order that was taken back say only whether a reader is to go out: what one has found holds back through each of them.
 * `unjudged` are the names of the agents whose report waits to be judged.
 */
export function planReading(facts: ReadingFacts, unjudged: readonly string[]): PlanReading | null {
  const { work, session, plan, helpers, running, entries, log, orders, takenBack, isShut } = facts
  if (work === null || plan === null || log === null) return null
  const documents = new Set(itemsOfSpecification(plan, session.name).map(({ id }) => id))
  const isRead = helpers.some(({ job, item, report }) => job === 'read-plan' && report !== null && documents.has(item ?? ''))
  if (work.kind !== 'build' || session.way !== 'thorough' || isRead) return null

  const isReader = (name = ''): boolean => name.startsWith(`${requirementsItem(session.name)}-`)
  const waits = (key: string, sentence: string | null = null): PlanReading => ({ key, sentence, isOrderDue: false, names: [] })
  const isStarting = ({ kind, agent }: LedgerEntry): boolean => (kind === 'dispatch' || kind === 'message') && isReader(agent)
  // Each of these is named by itself, or comes by itself.
  const isAtWork = running.some(isReader) || unjudged.some(isReader) || entries.some(isStarting)
  const judged = log.filter((line) => isOfKind(line, 'judged')).filter(({ agent }) => isReader(agent))
  const isAccepted = judged.some(({ verdict }) => verdict === 'accepted')
  // One given to a part would keep that part from landing, so it still has to be put right in the plan. What the reader
  // met beside its task has no class and is no point of the plan.
  const isPoint = ({ kind, class: weight, from, agent }: LedgerEntry): boolean =>
    (kind === 'finding' && weight !== undefined && isReader(from)) || (kind === 'question' && isReader(agent))
  const names = entries.filter((one) => one.holder === 'coordinator' && isPoint(one)).map(({ id }) => id)
  if (isAccepted && names.length > 0) return isAtWork ? waits('at work') : { ...waits(`points ${names.join(' ')}`, texts.points(names)), names }

  const hasSpecification = plan.sessions.some(({ name, specification }) => name === session.name && specification !== null)
  if (partsOfSession(plan, work.kind, session.name).length < (hasSpecification ? 1 : fewestParts)) return null
  // Whoever only mends what was found builds nothing of the requirements, and neither does what they land.
  const fixers = helpers.filter(({ job }) => job === 'fix')
  const isHeldBuilder = ({ name, job }: (typeof orders)[number]): boolean =>
    job === 'build' && entries.some(({ kind, agent }) => kind === 'dispatch' && agent === name)
  const hasLanded = log.some((line) => line.session === session.name && isOfKind(line, 'landed') && !fixers.some(({ name }) => name === line.agent))
  if (hasWriter({ session, helpers: helpers.filter((one) => !fixers.includes(one)) }) || orders.some(isHeldBuilder) || hasLanded) return null
  if (takenBack.some(isReader)) return null
  // The file that cannot be read may be the reader's, and is named by the health block.
  if (isShut) return waits('unknown')
  if (isAtWork) return waits('at work')
  if (isAccepted) return null

  const began = ({ dispatchedAt = '' }: Helper): number => Date.parse(dispatchedAt) || 0
  const last = helpers.filter(({ name }) => isReader(name)).toSorted((one, other) => began(one) - began(other)).at(-1)
  const isWritten = orders.some(({ name }) => isReader(name) && !helpers.some((one) => one.name === name))
  const due = (state: string, sentence: string): PlanReading => ({ key: `${state}${isWritten ? ' ordered' : ''}`, sentence, isOrderDue: true, names: [] })
  if (last === undefined) return due('due', texts.due)
  const { name, rounds = 1 } = last
  const isBack = judged.some((line) => line.agent === name && line.round === rounds)
  return due(`${name} ${String(rounds)}`, isBack ? texts.sentBack(name) : texts.brokeOff(name))
}
