// The end of a turn of the main conversation: what is due is named, and the conversation may be compacted.
import type { EngineInterface, TurnCompleteInput } from 'claude-code'
import { findLiveSession } from '../io/holder.ts'
import type { Run } from '../ops/do.ts'
import { opening } from '../text/due.ts'
import { estimateTexts } from '../text/estimate.ts'
import { tellNothingRuns } from './away.ts'
import { dueLine } from './due.ts'
import { workToLose } from './holder.ts'
import { compactAtSeam } from './seam.ts'
import { makeScope } from './session.ts'
import { askPart } from './turn.ts'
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
  // Also where no work is held yet, since "Shall I build this?" can end its turn before one is opened.
  if (e.reason === 'answer') await $.state.set({ plugin: 'orchestra', key: 'hasReplied' }, true)
  // The state is asked before any file, so that a plain chat costs none.
  if ((await workToLose($)) === null) return
  const scope = await makeScope($, run)
  run.know(scope)
  const live = await findLiveSession($, scope)
  if (live === null) return
  const isAnswered = e.reason === 'answer'
  const ask = { event, signal: run.signal }
  const before = await readTold($)
  const week = await askPart($, ask, 'the week', () => weekLine($, scope, live, isAnswered))
  const tellAway = () => askPart($, ask, 'nothing runs', () => tellNothingRuns($, scope, live, isAnswered))
  if (!isAnswered) {
    if (e.reason !== 'aborted') await tellAway()
    return
  }
  const due = await askPart($, ask, 'what is due', () => dueLine($, scope, live))
  const lines = [week, due].filter((line) => line !== null)
  if (lines.length > 0) {
    // Not awaited: the answer comes as the new turn starts, and this handler would stay open until then.
    // https://code.claude.com/docs/en/plugins/mods/api, "Start a turn from a background job"
    void submit($, `${opening} ${lines.join('\n')}`, before, await readTold($))
    return
  }
  await tellAway()
  await askPart($, ask, 'compact', () => compactAtSeam($, scope, live))
}

/**
 * After the person typed `/orchestra:estimate`: has Claude look for what would make the work better or faster, and gives the
 * sentence that tells the person so, or `null` where no work goes on here. No turn ends behind a command the program answers,
 * and Claude Code runs one that is typed during a turn only after it.
 */
export async function noteEstimateTyped($: EngineInterface, run: Run): Promise<string | null> {
  if ((await workToLose($)) === null) return null
  const scope = await makeScope($, run)
  run.know(scope)
  const live = await findLiveSession($, scope)
  if (live === null || live.session.stoppedAt !== null) return null
  const told = await readTold($)
  // Claude Code refuses a prompt from within the handler of a command, "it would wait on the turn this hook is holding".
  $.clock.after(0, () => {
    void submit($, `${opening} ${estimateTexts.look}`, told, told)
  })
  return estimateTexts.looks
}

/**
 * Sends the text in, and throws nothing. One that did not go in, as where the person stopped the turn it waited behind,
 * counts as not told: `toldDue` goes back to `before`, unless something was noted since this turn's end left it at `after`.
 */
async function submit(
  $: EngineInterface,
  text: string,
  before: readonly string[],
  after: readonly string[],
): Promise<void> {
  // The handler's own signal says nothing of a call that outlives it.
  const { signal } = new AbortController()
  await askPart($, { event, signal }, 'send the text', async () => {
    let isIn = false
    try {
      isIn = (await $.prompt.submit({ text })).drop === undefined
    } finally {
      if (!isIn && JSON.stringify(await readTold($)) === JSON.stringify(after)) {
        await $.state.set({ plugin: 'orchestra', key: 'toldDue' }, [...before])
      }
    }
  })
}

async function readTold($: EngineInterface): Promise<readonly string[]> {
  return (await $.state.get({ plugin: 'orchestra', key: 'toldDue' })).value ?? []
}
