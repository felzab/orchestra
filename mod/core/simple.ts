// The simple way: one conversation builds a work without a plan, and fresh agents check all of it once it is done.
import type { Helper, Plan, Session, UnstructuredReport, Work } from './records.ts'

/** Whether a work goes that way. The first call of `plan` makes the file, and from then on each part is read by itself. */
export const isSimple = ({ kind }: Pick<Work, 'kind'>, plan: Plan | null): boolean => plan === null && kind !== 'plan' && kind !== 'review'

/** The levels a call and a person name. */
export const levels = ['simple', 'thorough'] as const
export type Level = (typeof levels)[number]

/** The level by its name. A record holds `quick` for a simple work that nobody checks, since only words or a look change. */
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

export const isChecker = ({ job }: Pick<Helper, 'job'>): boolean => job === 'check'

/** Where more lines than these changed since, whoever checked looks at the repair too. */
export const linesToLookAt = 50

/** One round of an agent that checked. */
export interface Look {
  readonly name: string
  readonly at: string
  /** The commit it looked at, or `null` where the result is in none. */
  readonly commit: string | null
  /** How many points it called serious, or `null` where its answer does not say. */
  readonly serious: number | null
}

/** How many points such an answer calls serious, or `null` where it does not say, and so is none. */
export function seriousIn(answer: string): number | null {
  const [, count] = /^\W*SERIOUS:\W*(\d+)/m.exec(answer) ?? []
  return count === undefined ? null : Number(count)
}

export const lookOf = ({ name, at, commit, unstructured }: UnstructuredReport): Look => ({
  ...{ name, at, commit: commit ?? null, serious: seriousIn(unstructured) },
})
