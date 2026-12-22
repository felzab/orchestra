import type { EngineInterface } from 'claude-code'
import type { DispatchHold } from '../core/types.ts'

/** The person's stop for the week, as an entry of the list the dispatch asks. */
export function weekHold(_$: EngineInterface): DispatchHold {
  return { name: 'the week', ask: () => Promise.resolve(null) }
}
