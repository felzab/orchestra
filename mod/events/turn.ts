// The start of a turn.
import type { EngineInterface, TurnStartInput } from 'claude-code'
import { noteTurn } from '../io/holder.ts'
import type { Run } from '../ops/do.ts'
import { stepBack } from './holder.ts'
import { makeScope } from './session.ts'

/** An agent's turn decides nothing about the folder. */
export async function beginTurn($: EngineInterface, e: TurnStartInput, { signal, know }: Run): Promise<void> {
  if (e.agentId !== undefined) return
  await noteTurn($, e.turnId)
  if (e.turnId !== '') return // `stepBack` is not built yet. Whoever builds it takes this line out.
  const scope = await makeScope($, signal)
  know(scope)
  const sentence = await stepBack($, scope)
  if (sentence !== null) $.ui.log(sentence)
}
