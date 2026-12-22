// The end of a turn of the main conversation: what is due is named, and the conversation may be compacted.
import type { EngineInterface, TurnCompleteInput } from 'claude-code'
import { findLiveSession } from '../io/holder.ts'
import type { Run } from '../ops/do.ts'
import { tellNothingRuns } from './away.ts'
import { dueLine } from './due.ts'
import { workToLose } from './holder.ts'
import { compactAtSeam } from './seam.ts'
import { makeScope } from './session.ts'
import { weekLine } from './week-stop.ts'

/**
 * Run at the end of every turn, an agent's too, which it leaves. The week's share is noted however the turn ended. All
 * the rest follows an answer alone: after Esc the person has the word, and after an error a text would begin the next
 * turn that fails. What is to be said goes in as one prompt, and only a turn with nothing to say is a seam.
 */
export async function noteTurnEnd($: EngineInterface, e: TurnCompleteInput, run: Run): Promise<void> {
  // The state is asked before any file, so that a plain chat costs none.
  if (e.agentId !== undefined || (await workToLose($)) === null) return
  const scope = await makeScope($, run)
  run.know(scope)
  const live = await findLiveSession($, scope)
  if (live === null) return
  const isAnswered = e.reason === 'answer'
  const week = await weekLine($, scope, live, isAnswered)
  if (!isAnswered) return
  const due = await dueLine($, scope, live)
  const lines = [week, due].filter((line) => line !== null)
  if (lines.length > 0) {
    await $.prompt.submit({ text: lines.join('\n') })
    return
  }
  await tellNothingRuns($, scope, live)
  await compactAtSeam($, scope, live)
}
