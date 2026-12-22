// A prompt of the main conversation, and the start of a turn.
import type { EngineInterface, TurnStartInput } from 'claude-code'
import { noteTurn } from '../io/holder.ts'
import { takeNote } from '../io/tree-fallback.ts'
import type { Run } from '../ops/do.ts'
import { stepBack, workToLose } from './holder.ts'
import { isUnsought, makeScope, seekHeldWork } from './session.ts'

/**
 * An agent's turn decides nothing about the folder, and begins with the note on its tree where that was made anew, since
 * nothing said earlier reaches an agent that a message starts again. The main conversation's looks once more, since
 * Claude Code hands a prompt that orchestra itself sends, as from a timer, to no `prompt.submit` of orchestra's.
 */
export async function beginTurn($: EngineInterface, e: TurnStartInput, run: Run): Promise<void> {
  const { agentId } = e
  if (agentId !== undefined) {
    const text = takeNote(agentId)
    if (text !== null) {
      await $.session.append({ message: { type: 'user', content: [{ type: 'text', text }] }, agentId })
    }
    return
  }
  await noteTurn($, e.turnId)
  await takePrompt($, run)
}

/**
 * Run before a prompt enters the main conversation, whoever sent it: the person, a script, a notice or another session.
 * What is said here the model reads with that prompt. The first request of a turn does not wait for `turn.start`. A plain
 * chat asks the state alone here, and neither the disk nor another program.
 */
export async function takePrompt($: EngineInterface, run: Run): Promise<void> {
  if (!(await isUnsought($)) && (await workToLose($)) === null) return
  const scope = await makeScope($, run)
  run.know(scope)
  await seekHeldWork($, scope)
  await stepBack($, scope)
}
