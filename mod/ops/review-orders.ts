// Writes the orders of the readers of a stage.
import type { EngineInterface } from 'claude-code'
import type { Call, Outcome, Passable } from '../core/types.ts'

export function orderReaders(_$: EngineInterface, _call: Call): Promise<Outcome | Passable> {
  return Promise.resolve({ kind: 'failed', text: 'Not built yet.' })
}
