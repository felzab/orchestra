import type { EngineInterface } from 'claude-code'
import type { DispatchHold, Scope } from '../core/types.ts'
import { findLiveSession } from '../io/holder.ts'
import { noteStand, orderOf, readStand } from '../io/week-held.ts'
import { weekHoldTexts } from '../text/week-hold.ts'

/** The person's stop for the week, as an entry of the list the dispatch asks. */
export function weekHold($: EngineInterface): DispatchHold {
  return {
    name: 'the week',
    ask: async (scope, agent) => {
      const stand = await readStand($, scope, agent)
      if (stand === null) return null
      await noteStand($, stand)
      const { share, stop, resetsAt } = stand
      if (!stand.isHeld || (share < 100 && (await readsForNext($, scope, agent)))) return null
      const who = agent === '' ? 'it' : agent
      const sentence = share < stop ? weekHoldTexts.waits(who) : weekHoldTexts.held(who, share, stop, resetsAt)
      return { trigger: 'reset', sentence }
    },
  }
}

/**
 * Whether this is the one reader of what the session leaves for the next, without whom a session whose work is done could
 * not end. `end` files its order, whose item is the session.
 */
async function readsForNext($: EngineInterface, scope: Scope, agent: string): Promise<boolean> {
  const live = await findLiveSession($, scope)
  const order = live === null ? null : await orderOf($, live, agent)
  return order?.job === 'read-plan' && order.item === live?.session.name
}
