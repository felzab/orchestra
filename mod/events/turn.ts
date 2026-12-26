// A prompt of the main conversation, and the start of a turn.
import type { EngineInterface, PromptSubmitInput, TurnStartInput } from 'claude-code'
import { StepFailed } from '../core/fault.ts'
import { isFromPerson } from '../core/holder.ts'
import type { Scope } from '../core/types.ts'
import { recordFault, showFault } from '../io/fault.ts'
import { noteTurn } from '../io/holder.ts'
import { takeNote } from '../io/tree-fallback.ts'
import type { Run } from '../ops/do.ts'
import { awayTexts } from '../text/away.ts'
import { takeBlock } from './answers.ts'
import { endAway } from './away.ts'
import { stepBack, workToLose } from './holder.ts'
import { makeScope } from './session.ts'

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
 * set-up's questions are answered in the turn that gave them out, so the next one ends them. The ready line of a
 * turn goes with it too, where something was left unweighed.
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
  await $.state.set({ plugin: 'orchestra', key: 'setUpOpen' }, false)
  await $.state.set({ plugin: 'orchestra', key: 'toWeigh' }, null)
  await giveWay($, run)
}

/**
 * Run before a prompt enters the main conversation, whoever sent it: the person, a script, a notice or another session.
 * What is said here the model reads with that prompt. The first request of a turn does not wait for `turn.start`. A plain
 * chat asks the state alone here, and neither the disk nor another program.
 *
 * What the person's own prompt does comes in this order: it lets new work go out again after the week's stop, then its
 * answers from a page are recorded, and being away ends last, so that a question just answered is not counted as waiting.
 * `/orchestra:away` alone does not end being away. Each part is asked by itself, so that a block that stands recorded is
 * replaced also where being away could not be ended. It gives what goes on changed, or `null`.
 */
export async function takePrompt($: EngineInterface, e: PromptSubmitInput, run: Run): Promise<PromptChange | null> {
  const ask = { event: 'prompt.submit', signal: run.signal }
  const scope = await askPart($, ask, 'step back', () => giveWay($, run))
  if (!isFromPerson(e.origin.kind)) return null
  await $.state.set({ plugin: 'orchestra', key: 'waitsForPerson' }, null)
  const take = <T>(part: () => Promise<T>): Promise<T | null> => askPart($, ask, 'take the answers', part)
  const text = await take(() => takeBlock($, e, run, take))
  // Without a work nobody counts as away. `begin` ends it where the page this prompt brings takes the folder.
  const isLeaving = e.command?.name === 'orchestra:away'
  const line =
    scope === null || isLeaving ? null : await askPart($, ask, 'end being away', () => endAway($, scope))
  if (text === null && line === null) return null
  return {
    ...(text === null ? {} : { text }),
    ...(line === null ? {} : { context: [...(e.context ?? []), awayTexts.forClaude(line)] }),
  }
}

/**
 * What one part of a handler gives, or `null` where it breaks. That is one fault, said once, and the parts behind it are
 * asked all the same. `step` names the part in the fault's record.
 */
export async function askPart<T>(
  $: EngineInterface,
  { event, signal }: { readonly event: string; readonly signal: AbortSignal },
  step: string,
  part: () => Promise<T>,
): Promise<T | null> {
  try {
    return await part()
  } catch (error) {
    // Claude Code has given up on the handler, and its calls reject for that alone.
    if (signal.aborted) throw error
    const place = { event, operation: null, tool: null, agentId: null }
    showFault($, place, await recordFault($, null, new StepFailed(step, error), place))
    return null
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
