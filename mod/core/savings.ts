// When a reading of the plan for savings is due.
import { savingsTexts } from '../text/savings.ts'
import type { DueFacts } from './due.ts'
import { isUnderWay, toCome } from './forecast.ts'
import { partsOf } from './readers.ts'
import { hasNothingLeft, idleItems, isOfSession, type Sent } from './ready.ts'
import {
  type Helper,
  isOfKind,
  type LedgerEntry,
  type LedgerLine,
  type LogFields,
  openEntries,
  type Plan,
  type PlannedItem,
  type Session,
  type Work,
} from './records.ts'

/** What a look at the plan found: a reading that is due, or the count a later growth is measured by. */
export interface SavingsLook {
  /** Changes with what is due, so that the line at a turn's end names it once. */
  readonly key: string
  readonly why: LogFields<'savings'>['why']
  /** The agents that are planned now. */
  readonly agents: number
  /** Whether the log holds its line already. Where not, the one who asked writes it. */
  readonly isNoted: boolean
  /** What the coordinator is told, or `null` where no reading is due. */
  readonly sentence: string | null
}

export type SavingsFacts = Pick<DueFacts, 'work' | 'session' | 'plan' | 'helpers' | 'orders' | 'log'>

/** The one checklist a reader of a plan for savings holds, and no other reader of a plan. */
export const savingsChecklist = 'estimate'

/** So many parts have to be open for a reading to change enough. */
const fewestParts = 4
/** By this the planned agents grow before the plan is read again. */
const growth = 1.5

/**
 * `null` where nothing is due and nothing is to be noted. One that became due stands until a reader has reported, so one
 * that died has read nothing, and but for a typed one while enough parts are open. A growth is counted from the last one,
 * or from the agents that were planned as the first writer went out.
 */
export function savingsDue(facts: SavingsFacts): SavingsLook | null {
  const stand = standOf(facts)
  if (stand === null) return null
  const { agents, open, last } = stand
  const look = (why: SavingsLook['why'], count = agents, isNoted = false): SavingsLook => ({
    ...{ key: `${why} ${String(count)}`, why, agents: count, isNoted },
    sentence: why === 'firstWriter' ? null : savingsTexts.due,
  })
  if (last === null) {
    if (open >= fewestParts) return look('plan')
    return hasWriter(facts) ? look('firstWriter') : null
  }
  const { why, at } = last
  const isRead = savingsReaders(facts).some((one) => one.report !== null && endOf(one, facts) >= Date.parse(at))
  if (why !== 'firstWriter' && !isRead) {
    return why === 'typed' || open >= fewestParts ? look(why, last.agents, true) : null
  }
  return agents >= last.agents * growth && open >= fewestParts ? look('grown') : null
}

/** The reading the person asks for by typing the command, or `null` where none may go out. It is not kept for later. */
export function savingsTyped(facts: SavingsFacts): Pick<SavingsLook, 'why' | 'agents'> | null {
  const stand = standOf(facts)
  return stand === null ? null : { why: 'typed', agents: stand.agents }
}

/** What decides whether a reading may go out at all, or `null` where none may: below `thorough`, and while one runs. */
function standOf(facts: SavingsFacts) {
  const { work, session, plan, helpers, log } = facts
  if (work === null || plan === null || log === null || session.way !== 'thorough') return null
  const readers = savingsReaders(facts)
  if (readers.some(isUnderWay)) return null
  const called = toCome({ kind: work.kind, plan, session, helpers })
  const open = openParts(plan, { work, session, helpers, log }).length
  if (called === null || open === 0) return null
  const sent = helpers.filter((one) => one.session === session.name && !readers.includes(one))
  const last = log.filter((line) => isOfKind(line, 'savings')).findLast((line) => line.session === session.name) ?? null
  return { agents: called.length + sent.length, open, last }
}

/** The parts of the plan this session builds. One that names no session is everybody's. */
export function partsOfSession(plan: Plan, kind: Work['kind'], session: string): readonly PlannedItem[] {
  return partsOf(plan, kind).filter((one) => isOfSession(plan, one, session))
}

/** Those of them somebody still has to go out for. Of a document, a study and a review nothing ever lands. */
export function openParts(plan: Plan, sent: Sent & { readonly session: Pick<Session, 'name'> }): readonly PlannedItem[] {
  const { work, session } = sent
  const idle = idleItems(plan, sent)
  return partsOfSession(plan, work.kind, session.name).filter(
    (one) => one.landed === undefined && !idle.has(one.id) && !hasNothingLeft(one, plan, [session.name]),
  )
}

/** The agents of this session that read or read its plan for savings. */
export function savingsReaders({ session, helpers, orders }: {
  readonly session: Pick<Session, 'name'>
  readonly helpers: readonly Helper[]
  readonly orders: readonly Pick<SavingsFacts['orders'][number], 'name' | 'checklists'>[]
}): readonly Helper[] {
  const names = orders.filter(({ checklists }) => isSavingsOrder(checklists)).map(({ name }) => name)
  return helpers.filter((one) => one.session === session.name && one.job === 'read-plan' && names.includes(one.name))
}

/** The item in the order of whoever reads a session's plan for savings, which stands in no plan. */
export const savingsItem = (session: string): string => `${session}-SAVINGS`

/** Whether the entry is what such a reader proposed, by the name its order gave it. What else it found is no proposal. */
export const isSavingsProposal = ({ class: weight, from = '' }: LedgerEntry): boolean =>
  weight === 'optional' && /^\S+-SAVINGS-READ-PLAN(?:-\d+)? /.test(from)

/** Whether an order with these files of checklists is one to look for savings. */
export const isSavingsOrder = (checklists: readonly string[]): boolean =>
  checklists.length === 1 && checklists[0]?.endsWith(`/${savingsChecklist}.md`) === true

/**
 * What such readers proposed that nobody has answered yet. A question put to the person is an answer, and so is the item
 * that builds it.
 */
export const unanswered = (entries: readonly LedgerEntry[], readers: readonly Helper[]): readonly LedgerEntry[] =>
  entries.filter((entry) => entry.holder === 'coordinator' && entry.item === undefined && isProposal(entry, readers))

/** By `jobs/read-plan.md` each proposal is of the class `optional`, and what else such a reader found is of another. */
const isProposal = ({ kind, class: weight, from = '' }: LedgerEntry, readers: readonly Helper[]): boolean =>
  kind === 'finding' && weight === 'optional' && readers.some(({ name }) => from.startsWith(`${name} `))

/** Each proposal of such readers with what became of it, as the ledger has it. */
export function proposalsIn(lines: readonly LedgerLine[], readers: readonly Helper[]) {
  const open = new Map(openEntries(lines).map((entry) => [entry.id, entry]))
  return lines.flatMap((line) => {
    if (line.event !== 'open' || !isProposal(line, readers)) return []
    const closed = lines.findLast((one) => one.id === line.id && one.event === 'close')
    return [{ text: line.text, open: open.get(line.id) ?? null, closed: closed?.event === 'close' ? closed : null }]
  })
}

/** Whether an agent of this session went out to build. */
export const hasWriter = ({ session, helpers }: Pick<SavingsFacts, 'session' | 'helpers'>): boolean =>
  helpers.some((one) => one.session === session.name && one.type === 'orchestra:writer')

/** When a reader that does not run any more ended, in milliseconds. */
function endOf({ name, dispatchedAt = '' }: Helper, { log }: SavingsFacts): number {
  const end = log?.findLast(({ kind, agent }) => (kind === 'reported' || kind === 'ended') && agent === name)
  return Date.parse(end?.at ?? dispatchedAt)
}
