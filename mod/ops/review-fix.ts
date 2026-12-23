// Has a fix read by the reader who found the fault.
import type { EngineInterface } from 'claude-code'
import type { Call, Outcome } from '../core/types.ts'

export function readFix(_$: EngineInterface, _call: Call): Promise<Outcome> {
  return Promise.resolve({ kind: 'failed', text: 'Not built yet.' })
}
