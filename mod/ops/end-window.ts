import type { EngineInterface } from 'claude-code'
import type { EndStep } from '../core/types.ts'
import { takeWindowBack } from '../io/window.ts'

export function windowSteps($: EngineInterface): readonly EndStep[] {
  return [
    {
      name: 'unset the window',
      run: async () => {
        await takeWindowBack($)
        return null
      },
    },
  ]
}
