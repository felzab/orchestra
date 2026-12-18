// The start of a turn.
import type { EngineInterface, TurnStartInput } from 'claude-code'
import { noteTurn } from '../io/holder.ts'
import type { Run } from '../ops/do.ts'
import { stepBack, workToLose } from './holder.ts'
import { isUnsought, makeScope, seekHeldWork } from './session.ts'

/** An agent's turn decides nothing about the folder. */
export async function beginTurn($: EngineInterface, e: TurnStartInput, { signal, know }: Run): Promise<void> {
  if (e.agentId !== undefined) return
  await noteTurn($, e.turnId)
  if (!(await isUnsought($)) && (await workToLose($)) === null) return
  const scope = await makeScope($, signal)
  know(scope)
  await seekHeldWork($, scope)
  await stepBack($, scope)
}
