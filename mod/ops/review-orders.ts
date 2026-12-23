// Writes the orders of the readers of a stage.
import type { EngineInterface } from 'claude-code'
import type { BriefPart, Call, ChecklistRule, Outcome, Passable } from '../core/types.ts'

/** What an order is rendered from beside its facts, as `brief` has it too. */
export interface OrderLists {
  readonly parts: readonly BriefPart[]
  readonly rules: readonly ChecklistRule[]
}

/** What the order of a reader of a stage holds besides. */
export function readerParts(_$: EngineInterface): readonly BriefPart[] {
  return []
}

export function orderReaders(_$: EngineInterface, _call: Call, _lists: OrderLists): Promise<Outcome | Passable> {
  return Promise.resolve({ kind: 'failed', text: 'Not built yet.' })
}
