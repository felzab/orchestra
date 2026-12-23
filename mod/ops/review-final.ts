// Writes the order of the reader who reads a whole work at its end.
import type { EngineInterface } from 'claude-code'
import type { Call, Outcome, Passable } from '../core/types.ts'

export function orderFinal(_$: EngineInterface, _call: Call): Promise<Outcome | Passable> {
  return Promise.resolve({ kind: 'failed', text: 'Not built yet.' })
}
