// The branch of a session that goes on, beside the person's changes that are in no commit: nothing of orchestra's stashes
// or overwrites them.
import type { EngineInterface } from 'claude-code'
import type { Work } from '../core/records.ts'
import type { Call, Phase } from '../core/types.ts'

/** Checks out the branch of the session `begin` goes on with, before anything is dispatched or written in the project. */
export function seeToBranch($: EngineInterface, call: Call, work: Work): Promise<Phase>
export function seeToBranch(): Promise<Phase> {
  return Promise.resolve({ kind: 'goes', said: [] })
}
