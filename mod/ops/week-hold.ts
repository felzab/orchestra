import type { EngineInterface } from 'claude-code'
import type { DispatchHold } from '../core/types.ts'
import { noteStand, readStand } from '../io/week-held.ts'
import { weekHoldTexts } from '../text/week-hold.ts'

/** The person's stop for the week, as an entry of the list the dispatch asks. */
export function weekHold($: EngineInterface): DispatchHold {
  return {
    name: 'the week',
    ask: async (scope, agent) => {
      const stand = await readStand($, scope)
      if (stand === null) return null
      await noteStand($, stand)
      if (!stand.isHeld) return null
      const { share, stop, resetsAt } = stand
      return { trigger: 'reset', sentence: share < stop ? weekHoldTexts.waits(agent) : weekHoldTexts.held(agent, share, stop, resetsAt) }
    },
  }
}
