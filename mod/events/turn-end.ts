// The end of a turn of the main conversation: what is due is named, and the conversation may be compacted.
import type { EngineInterface, TurnCompleteInput } from 'claude-code'
import type { Told } from '../../types/index.d.ts'
import type { Run, Scope } from '../core/types.ts'
import { findLiveSession, type Live } from '../io/at-hand.ts'
import { orFault } from '../io/fault.ts'
import { makeScope } from '../io/scope.ts'
import { noteTold, readTold } from '../io/told.ts'
import { opening } from '../text/due.ts'
import { estimateTexts } from '../text/estimate.ts'
import { tellNothingRuns } from './away.ts'
import { dueLine } from './due.ts'
import { workToLose } from './holder.ts'
import { compactAtSeam } from './seam.ts'
import { weekLine } from './week-stop.ts'

const event = 'turn.complete'

/**
 * Run at the end of every turn, an agent's too, which it leaves. The week's share is noted however the turn ended, and a
 * person who is away hears that nothing goes on, but for a turn that somebody stopped. All the rest follows an answer
 * alone: after Esc the person has the word, and after an error a text would begin the next turn that fails. What is to be
 * said goes in as one prompt, and only a turn with nothing to say is a seam. Each part is asked by itself, so that one that
 * breaks silences no other.
 */
export async function noteTurnEnd($: EngineInterface, e: TurnCompleteInput, run: Run): Promise<void> {
  if (e.agentId !== undefined) return
  const found = await findLive($, run)
  if (found === null) return
  const { scope, live } = found
  const isAnswered = e.reason === 'answer'
  const ask = { event, signal: run.signal }
  const before = await readTold($)
  const week = await orFault($, ask, 'the week', () => weekLine($, scope, live, isAnswered))
  const tellAway = () => orFault($, ask, 'nothing runs', () => tellNothingRuns($, scope, live, isAnswered))
  if (!isAnswered) {
    if (e.reason !== 'aborted') await tellAway()
    return
  }
  const due = await orFault($, ask, 'what is due', () => dueLine($, scope, live))
  const lines = [week, due].filter((line) => line !== null)
  if (lines.length > 0) {
    // Not awaited: the answer comes as the new turn starts, and this handler would stay open until then.
    // https://code.claude.com/docs/en/plugins/mods/api, "Start a turn from a background job"
    void submit($, `${opening} ${lines.join('\n')}`, before, await readTold($))
    return
  }
  await tellAway()
  await orFault($, ask, 'compact', () => compactAtSeam($, scope, live))
}

/**
 * After the person typed `/orchestra:estimate`: has Claude look for what would make the work better or faster, and gives the
 * sentence that tells the person so, or `null` where no work goes on here. No turn ends behind a command the program answers,
 * and Claude Code runs one that is typed during a turn only after it.
 */
export async function noteEstimateTyped($: EngineInterface, run: Run): Promise<string | null> {
  const found = await findLive($, run)
  if (found === null || found.live.session.stoppedAt !== null) return null
  const told = await readTold($)
  submitBehind($, `${opening} ${estimateTexts.look}`, told, told)
  return estimateTexts.looks
}

/**
 * After the person left or came back while no turn runs: names what is due, as the end of a turn does, so that the work goes
 * on or their questions come without a message of theirs. `pressed` is what stood on the button, where they pressed one.
 */
export async function sendDue($: EngineInterface, run: Run, pressed?: string): Promise<void> {
  const found = await findLive($, run)
  if (found === null) return
  const before = await readTold($)
  const due = await dueLine($, found.scope, found.live)
  if (due === null) return
  const text = `${opening} ${due}`
  const after = await readTold($)
  if (pressed === undefined) submitBehind($, text, before, after)
  else void submit($, text, before, after, pressed)
}

/** The live session of the work this conversation holds, with the scope, or `null`. A plain chat asks the state alone here, and no file. */
async function findLive($: EngineInterface, run: Run): Promise<{ readonly scope: Scope; readonly live: Live } | null> {
  if ((await workToLose($)) === null) return null
  const scope = await makeScope($, run)
  run.know(scope)
  const live = await findLiveSession($, scope)
  return live === null ? null : { scope, live }
}

/**
 * Sends the text in behind the answer to a command, since Claude Code refuses a prompt from within its handler, "it would
 * wait on the turn this hook is holding".
 */
function submitBehind($: EngineInterface, text: string, before: Told, after: Told): void {
  $.clock.after(0, () => {
    void submit($, text, before, after)
  })
}

/**
 * Sends the text in, and throws nothing. One that did not go in, as where the person stopped the turn it waited behind,
 * counts as not told: what was told goes back to `before`, unless something was noted since this turn's end left it at `after`.
 * `pressed` names the person's press this answers. Without it Claude Code drops a text that comes after they stopped a turn,
 * until they have sent a message (`consent` of `PromptSubmitArgs` in Claude Code's declarations).
 */
async function submit(
  $: EngineInterface,
  text: string,
  before: Told,
  after: Told,
  pressed?: string,
): Promise<void> {
  // The handler's own signal says nothing of a call that outlives it.
  const { signal } = new AbortController()
  await orFault($, { event, signal }, 'send the text', async () => {
    let isIn = false
    try {
      isIn = (await $.prompt.submit({ text, ...(pressed === undefined ? {} : { consent: pressed }) })).drop === undefined
    } finally {
      if (!isIn && JSON.stringify(await readTold($)) === JSON.stringify(after)) {
        await noteTold($, before)
      }
    }
  })
}
