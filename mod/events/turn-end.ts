// The end of a turn of the main conversation: what is due is named, and the conversation may be compacted.
import type { EngineInterface, TurnCompleteInput } from 'claude-code'
import { planFile } from '../core/paths.ts'
import { asPlan } from '../core/records.ts'
import { savingsTyped } from '../core/savings.ts'
import { isSimple } from '../core/simple.ts'
import type { Scope } from '../core/types.ts'
import { findLiveSession, type Live } from '../io/holder.ts'
import { logLine } from '../io/log.ts'
import { readJson } from '../io/store.ts'
import type { Run } from '../ops/do.ts'
import { opening } from '../text/due.ts'
import { estimateTexts } from '../text/estimate.ts'
import { simpleEndTexts } from '../text/estimate-simple.ts'
import { lookTexts, savingsTexts } from '../text/savings.ts'
import { tellNothingRuns } from './away.ts'
import { type DueLine, dueLine, noteSigns, readDue } from './due.ts'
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
  // Also where no work is held yet, since a playback that waits for a yes ends its turn before one is opened.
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
  const lines = [week, due?.line ?? null].filter((line) => line !== null)
  if (lines.length > 0) {
    // Not awaited: the answer comes as the new turn starts, and this handler would stay open until then.
    // https://code.claude.com/docs/en/plugins/mods/api, "Start a turn from a background job"
    void submit($, `${opening} ${lines.join('\n')}`, before, await readTold($), () => noteNamed($, scope, live, due))
    return
  }
  await tellAway()
  await askPart($, ask, 'compact', () => compactAtSeam($, scope, live))
}

/**
 * After the person typed `/orchestra:estimate`: makes a reading of the plan for savings due where one may go out, and names
 * it with what else is due. In a work without a plan Claude looks itself, at once. It gives the sentence that tells the person so, or `null` where nobody looks. No turn ends
 * behind a command the program answers, and Claude Code runs one that is typed during a turn only after it.
 */
export async function noteEstimateTyped($: EngineInterface, run: Run): Promise<string | null> {
  if ((await workToLose($)) === null) return null
  const scope = await makeScope($, run)
  run.know(scope)
  const live = await findLiveSession($, scope)
  if (live === null || live.session.stoppedAt !== null) return null
  const before = await readTold($)
  if (isSimple(live, null) && (await readJson($, planFile(live.folder), asPlan)).kind === 'missing') {
    submitLater($, `${opening} ${simpleEndTexts.look}`, before, before, () => Promise.resolve())
    return simpleEndTexts.looks
  }
  const facts = await readDue($, scope, live)
  const asked = savingsTyped(facts)
  // The command says of itself that the work is looked over, so that nobody does is said too.
  if (asked === null) return facts.log === null || (facts.plan?.items ?? []).length === 0 ? null : estimateTexts.nobodyLooks
  if (asked.who === 'running') {
    submitLater($, `${opening} ${savingsTexts.running}`, before, before, () => Promise.resolve())
    return lookTexts.running
  }
  await logLine($, scope, 'savings', { ...asked.noted }, live.work)
  const due = await dueLine($, scope, live)
  const after = await readTold($)
  if (due.line !== null) submitLater($, `${opening} ${due.line}`, before, after, () => noteNamed($, scope, live, due))
  // It is told of there once it was named, now or for the same reading before.
  return after.some((key) => key.startsWith('due savings ')) ? lookTexts.begins : lookTexts.later
}

/** For what runs after the handler that read `scope` is over, whose signal says nothing of it then. */
const outliving = (scope: Scope): Scope => ({ ...scope, signal: new AbortController().signal })

async function noteNamed($: EngineInterface, scope: Scope, { work }: Live, due: DueLine | null): Promise<void> {
  await noteSigns($, outliving(scope), work, due?.signs ?? [])
}

/** Claude Code refuses a prompt from within the handler of a command, "it would wait on the turn this hook is holding". */
function submitLater(
  $: EngineInterface,
  text: string,
  before: readonly string[],
  after: readonly string[],
  whenIn: () => Promise<void>,
): void {
  $.clock.after(0, () => {
    void submit($, text, before, after, whenIn)
  })
}

/**
 * Sends the text in, and throws nothing. One that did not go in, as where the person stopped the turn it waited behind,
 * counts as not told: `toldDue` goes back to `before`, unless something was noted since this turn's end left it at `after`.
 * `whenIn` runs once it is in.
 */
async function submit(
  $: EngineInterface,
  text: string,
  before: readonly string[],
  after: readonly string[],
  whenIn: () => Promise<void>,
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
    if (isIn) await whenIn()
  })
}

async function readTold($: EngineInterface): Promise<readonly string[]> {
  return (await $.state.get({ plugin: 'orchestra', key: 'toldDue' })).value ?? []
}
