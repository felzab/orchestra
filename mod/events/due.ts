// What is due once a turn of the main conversation has ended.
import type { EngineInterface } from 'claude-code'
import type { Scope } from '../core/types.ts'
import type { Live } from '../io/holder.ts'

/** Names what is due, each thing once until its own state changes, or gives `null`. Not built yet: nothing is named. */
export function dueLine(_$: EngineInterface, _scope: Scope, _live: Live): Promise<string | null> {
  return Promise.resolve(null)
}
