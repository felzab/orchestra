// What the handback says where the week's stop is reached as a session ends.
import type { EngineInterface } from 'claude-code'
import type { EndPart } from '../core/types.ts'
import { readSettings } from '../io/config.ts'
import { readUsage } from '../io/usage.ts'
import { endWeekStopStep, endWeekStopTexts } from '../text/end-week-stop.ts'

/** The next session has nothing that could fit above the stop yet, so the figure alone decides. */
export function weekStopParts($: EngineInterface): readonly EndPart[] {
  return [
    {
      kind: 'section',
      name: endWeekStopStep,
      text: async ({ call, next }) => {
        if (next === null) return null
        const week = await readUsage($)
        if (week.kind !== 'read') return null
        // The end stands recorded by now, so what the person ruled for the session that ended counts no more.
        const stop = Number((await readSettings($, call)).inForce.usageStopPercent.value)
        return week.percent < stop ? null : endWeekStopTexts.waits(next.name, week.percent, stop, week.resetsAt)
      },
    },
  ]
}
