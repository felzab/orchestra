// What a start says of the person's stop for the week.
import type { EngineInterface } from 'claude-code'
import type { Section } from '../core/types.ts'
import { readUsage } from '../io/usage.ts'
import { readStand } from '../io/week-held.ts'
import { takeStopMessage } from '../io/week-message.ts'
import { startWeekTexts } from '../text/start-week.ts'

/** How many points below the stop it is named from. */
const near = 10

export function weekParts($: EngineInterface): readonly Section[] {
  return [
    {
      name: 'the week',
      lines: async (call) => {
        const stand = await readStand($, call)
        if (stand === null) return (await readUsage($)).kind === 'noWeeklyWindow' ? [startWeekTexts.noLimit] : []
        if (stand.share < stand.stop - near) return []
        const message = await takeStopMessage($, call, stand)
        if (message !== null) return [startWeekTexts.stopped(message, stand)]
        const { share, stop, resetsAt, isHeld } = stand
        if (share < stop) return [startWeekTexts.near(share, stop)]
        // Beyond the limit itself the person's yes to usage credits lets everything go on.
        return isHeld ? [startWeekTexts.reached(share, stop, resetsAt)] : []
      },
    },
  ]
}
