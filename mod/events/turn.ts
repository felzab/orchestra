// A prompt of the main conversation, and the start of a turn.
import type { EngineInterface, PromptSubmitInput, TurnStartInput } from 'claude-code'
import { isFromPerson } from '../core/holder.ts'
import type { Run, Scope } from '../core/types.ts'
import { readAway } from '../io/away.ts'
import { orFault } from '../io/fault.ts'
import { noteTurn } from '../io/holder.ts'
import { takeNote } from '../io/make-tree.ts'
import { makeScope } from '../io/scope.ts'
import { tellModel } from '../io/tell-model.ts'
import { awaySteps, awayTexts } from '../text/away.ts'
import { takeBlock, takeNotice } from './answers.ts'
import { stepBack, workToLose } from './holder.ts'

/** What of a prompt goes on changed. */
interface PromptChange {
  readonly text?: string
  /** Holds the entries of `e.context` already. */
  readonly context?: readonly string[]
}

/**
 * An agent's turn decides nothing about the folder, and begins with the note on its tree where that was made anew, since
 * nothing said earlier reaches an agent that a message starts again. The main conversation's looks once more, since
 * Claude Code hands a prompt that orchestra itself sends, as from a timer, to no `prompt.submit` of orchestra's. The
 * set-up's questions are answered in the turn that gave them out, so the next one ends them.
 */
export async function beginTurn($: EngineInterface, e: TurnStartInput, run: Run): Promise<void> {
  const { agentId } = e
  if (agentId !== undefined) {
    const text = takeNote(agentId)
    if (text !== null) {
      await tellModel($, text, agentId)
    }
    return
  }
  await noteTurn($, e.turnId)
  await $.state.set({ plugin: 'orchestra', key: 'setUpOpen' }, false)
  await giveWay($, run)
}

/**
 * Run before a prompt enters the main conversation, whoever sent it: the person, a script, a notice or another session.
 * What is said here the model reads with that prompt. The first request of a turn does not wait for `turn.start`. A plain
 * chat asks the state alone here, and neither the disk nor another program.
 *
 * The person's own prompt lets new work go out again after the week's stop, and its answers from a page are recorded. It
 * ends no absence, whatever it says, so Claude is told that they still count as away. Each part is asked by itself, so that
 * a block that stands recorded is replaced also where the absence could not be read. Of all other prompts the notice that a
 * page's button sent answers is replaced alone. It gives what goes on changed, or `null`.
 */
export async function takePrompt($: EngineInterface, e: PromptSubmitInput, run: Run): Promise<PromptChange | null> {
  const ask = { event: 'prompt.submit', signal: run.signal }
  const scope = await orFault($, ask, 'step back', () => giveWay($, run))
  const take = <T>(part: () => Promise<T>): Promise<T | null> => orFault($, ask, 'take the answers', part)
  if (!isFromPerson(e.origin.kind)) {
    const text = await take(() => takeNotice($, e, run))
    return text === null ? null : { text }
  }
  await $.state.set({ plugin: 'orchestra', key: 'waitsForPerson' }, null)
  const text = await take(() => takeBlock($, e, run, take))
  // Without a work nobody counts as away.
  const away = scope === null ? null : await orFault($, ask, awaySteps.read, () => readAway($, scope))
  if (text === null && away === null) return null
  return {
    ...(text === null ? {} : { text }),
    ...(away === null ? {} : { context: [...(e.context ?? []), awayTexts.forClaude(away.since)] }),
  }
}

/** Steps back where another conversation has taken the folder. It gives the scope, or `null` where no work is held. */
async function giveWay($: EngineInterface, run: Run): Promise<Scope | null> {
  if ((await workToLose($)) === null) return null
  const scope = await makeScope($, run)
  run.know(scope)
  await stepBack($, scope)
  return scope
}
