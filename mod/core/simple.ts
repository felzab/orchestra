// The simple way: one conversation builds a work without a plan, and fresh agents check all of it once it is done.
import type { Helper, Plan, Session, UnstructuredReport, Work } from './records.ts'

/** Whether a work goes that way. The first call of `plan` makes the file, and from then on each part is read by itself. */
export const isSimple = ({ kind }: Pick<Work, 'kind'>, plan: Plan | null): boolean => plan === null && kind !== 'plan' && kind !== 'review'

/** The levels a call and a person name. */
export const levels = ['simple', 'thorough'] as const
export type Level = (typeof levels)[number]

/** The level by its name. A record holds `quick` for a simple work that nobody checks, since only a few words or a single
 * thing of the look change. */
export const levelOf = (way: Session['way']): Level => (way === 'thorough' ? way : 'simple')

/** The name of an agent that checks such a work: the first one's, and with a number each further one's of the same work. */
export const isCheckName = (name: string): boolean => /^CHECK(?:-(?:[2-9]|[1-9]\d+))?$/.test(name)

/** The first such name that no agent of the work has. */
export function freeCheckName(taken: readonly string[]): string {
  let count = 1
  const name = (): string => (count === 1 ? 'CHECK' : `CHECK-${String(count)}`)
  while (taken.includes(name())) count += 1
  return name()
}

/** Whether this session builds a stage that the end of the one before it named. Any other later session builds a wish. */
export const isNextStage = ({ sessions }: Pick<Work, 'sessions'>, { name }: Pick<Session, 'name'>): boolean =>
  sessions[sessions.findIndex((one) => one.name === name) - 1]?.nextStage !== undefined

export const isChecker = ({ job }: Pick<Helper, 'job'>): boolean => job === 'check'

const sentAt = ({ dispatchedAt = '' }: Helper): number => Date.parse(dispatchedAt) || 0

/**
 * The last who went out to check the work before this session, whom a later wish goes to, or `null` where nobody did. The
 * number in a name does not say who it is, since a further conversation can begin with `CHECK` again. One that was cut off has no report.
 */
export const knownChecker = (helpers: readonly Helper[], session: Session): string | null =>
  helpers.filter((one) => isChecker(one) && one.session !== session.name && one.report !== null).toSorted((one, other) => sentAt(one) - sentAt(other)).at(-1)?.name ?? null

/** A later wish of more changed lines than these is a work of its own size, and somebody fresh checks it. */
export const linesOfOwnSize = 300

/** Where more lines than these changed since, whoever checked looks at the repair too. */
export const linesToLookAt = 50

/** One round of an agent that checked. */
export interface Look {
  readonly name: string
  readonly round: number
  readonly at: string
  /** The commit it looked at, or `null` where the result is in none. */
  readonly commit: string | null
}

export const lookOf = ({ name, round, at, commit }: UnstructuredReport): Look => ({ name, round, at, commit: commit ?? null })
