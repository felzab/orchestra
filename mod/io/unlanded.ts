// The work of agents that is neither landed nor discarded.
import type { EngineInterface } from 'claude-code'
import type { Scope } from '../core/types.ts'

/** What one agent left that is in no landing. */
interface Unlanded {
  readonly agent: string
  /** `null` where that one is gone. */
  readonly tree: string | null
  readonly branch: string | null
  /** The last commit of its branch, and when it was made. */
  readonly commit: string | null
  readonly at: string | null
  /** Whether its tree holds changes in no commit. */
  readonly isUncommitted: boolean
}

/** Each of them in every session of the work. */
export function unlandedWork($: EngineInterface, scope: Scope, work: string): Promise<readonly Unlanded[]>
export function unlandedWork(): Promise<readonly Unlanded[]> {
  return Promise.resolve([])
}
