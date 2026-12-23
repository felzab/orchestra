// Closes a stage of the review.
import type { EngineInterface } from 'claude-code'
import type { Call, Outcome } from '../core/types.ts'

export function endStage(_$: EngineInterface, _call: Call): Promise<Outcome> {
  return Promise.resolve({ kind: 'failed', text: 'Not built yet.' })
}
