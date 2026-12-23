// What a start says of the person's stop for the week.
import type { EngineInterface } from 'claude-code'
import type { Section } from '../core/types.ts'
import { readSettings } from '../io/config.ts'
import { readUsage } from '../io/usage.ts'
import { startWeekTexts } from '../text/start-week.ts'
import type { View } from './start-parts.ts'

/** How many points below the stop it is named from. */
const near = 10

export function weekParts($: EngineInterface, _view: View): readonly Section[] {
  return [
    {
      name: 'the week',
      lines: async (call) => {
        const week = await readUsage($)
        if (week.kind === 'noWeeklyWindow') return [startWeekTexts.noLimit]
        if (week.kind === 'notReadYet') return []
        const stop = Number((await readSettings($, call)).inForce.usageStopPercent.value)
        return week.percent < stop - near ? [] : [startWeekTexts.near(week.percent, stop)]
      },
    },
  ]
}
