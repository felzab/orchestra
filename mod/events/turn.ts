// A prompt of the main conversation, and the start of a turn.
import type { EngineInterface, PromptSubmitInput, TurnStartInput } from 'claude-code'
import { noteTurn } from '../io/holder.ts'
import type { Run } from '../ops/do.ts'
import { stepBack, workToLose } from './holder.ts'
import { isUnsought, makeScope, seekHeldWork } from './session.ts'

/**
 * Run before a prompt enters the main conversation, whoever sent it: the person, a script, a notice or another session.
 * What is said here the model reads with that prompt. The first request of a turn does not wait for `turn.start`.
 */
export async function takePrompt($: EngineInterface, e: PromptSubmitInput, run: Run): Promise<void> {
  const { value: typed = null } = await $.state.get({ plugin: 'orchestra', key: 'typedStart' })
  // Without the id of a running turn the one before is over, and so is a page that counts in its turn alone. One that was
  // typed just now has no turn yet, and gets it at `turn.start`.
  if (e.turnId === undefined && typed !== null && typed.turnId !== null) await noteTurn($, 'the next')
  await lookForHolder($, run)
}

/**
 * An agent's turn decides nothing about the folder. The main conversation's looks once more, since Claude Code hands a
 * prompt that orchestra itself sends, as from a timer, to no `prompt.submit` of orchestra's.
 */
export async function beginTurn($: EngineInterface, e: TurnStartInput, run: Run): Promise<void> {
  if (e.agentId !== undefined) return
  await noteTurn($, e.turnId)
  await lookForHolder($, run)
}

/** A plain chat asks the state alone here, and neither the disk nor another program. */
async function lookForHolder($: EngineInterface, run: Run): Promise<void> {
  if (!(await isUnsought($)) && (await workToLose($)) === null) return
  const scope = await makeScope($, run)
  run.know(scope)
  await seekHeldWork($, scope)
  await stepBack($, scope)
}
