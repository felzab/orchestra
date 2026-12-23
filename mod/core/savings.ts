// When a reading of the plan for savings is due.
import type { DueFacts } from './due.ts'
import type { LogFields } from './records.ts'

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

/** `null` where nothing is due and nothing is to be noted. */
export function savingsDue(_facts: SavingsFacts): SavingsLook | null {
  return null
}
