// What the phases of a landing hand to one another.
import type { Helper, LeftBySetUp, PlannedItem } from './records.ts'
import type { AgentTree, Scope } from './types.ts'

export interface Landing {
  readonly scope: Scope
  readonly work: string
  /** The work's folder. */
  readonly folder: string
  readonly agent: Helper
  readonly item: PlannedItem | null
  /** The agent's tree, with its branch. */
  readonly tree: AgentTree
  /** The branch the landing goes to, and its commit as the landing began. */
  readonly sessionBranch: string
  readonly sessionTip: string
  /** Each path the agent's branch changes, from the repository's root. */
  readonly paths: readonly string[]
  /** The agent's own commits, the newest first, without those that `land` made in the tree. */
  readonly ownCommits: readonly string[]
  readonly leftBySetUp: LeftBySetUp
}
