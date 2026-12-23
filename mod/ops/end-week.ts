import type { EngineInterface } from 'claude-code'
import type { EndStep } from '../core/types.ts'
import { noteWeek } from '../io/week-log.ts'
import { estimateSteps } from '../text/estimate.ts'

export function weekSteps($: EngineInterface): readonly EndStep[] {
  return [
    {
      name: estimateSteps.noteWeek,
      run: async ({ call }) => {
        await noteWeek($, call, 'end')
        return null
      },
    },
  ]
}
