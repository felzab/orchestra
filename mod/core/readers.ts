// Who reads what in a review.
import type { Job } from './jobs.ts'
import type { PlannedItem } from './records.ts'

/** Whether an item is a stage of the review and so no work. The one function that says so. */
export const isStage = ({ stage }: Pick<PlannedItem, 'stage'>): boolean => stage !== undefined

/** What one agent of a stage is ordered to do. */
export interface ReaderPlan {
  readonly job: Job
  /**
   * The checklists it may hold, by name, or `null` for every one of its job's perspective. Of either, only those whose
   * `applies` holds stand in its order.
   */
  readonly checklists: readonly string[] | null
  /** The items and the flows it follows, and the files no item changed that are left to it. */
  readonly items: readonly string[]
  readonly flows: readonly string[]
  readonly files: readonly string[]
  /** The ids of the requirements it answers, and of those its order holds as text alone. */
  readonly asks: readonly string[]
  readonly holds: readonly string[]
  readonly questions: readonly ('statements' | 'evidence' | 'spareTest' | 'intent' | 'unmentioned')[]
  /** What its order holds besides, a block each. */
  readonly carries: readonly ('words' | 'messages' | 'intent' | 'proof' | 'exercise' | 'projectRules')[]
}
