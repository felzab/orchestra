// The compaction of the main conversation at a seam: the end of a turn that left nothing to say.
import type { EngineInterface } from 'claude-code'
import type { Scope } from '../core/types.ts'
import type { Live } from '../io/holder.ts'

/** Sets the timer from which the conversation is compacted, and returns. Not built yet: nothing is compacted. */
export function compactAtSeam(_$: EngineInterface, _scope: Scope, _live: Live): Promise<void> {
  return Promise.resolve()
}
