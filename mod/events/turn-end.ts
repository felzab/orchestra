// The end of a turn of the main conversation: what is due is named, and the conversation may be compacted.
import type { EngineInterface, TurnCompleteInput } from 'claude-code'
import { openParts, savingsChecklist, savingsTyped } from '../core/savings.ts'
import type { Scope } from '../core/types.ts'
import { findLiveSession, type Live } from '../io/holder.ts'
import { logLine } from '../io/log.ts'
import type { Run } from '../ops/do.ts'
import { opening } from '../text/due.ts'
import { savingsTexts } from '../text/savings.ts'
import { tellNothingRuns } from './away.ts'
import { type DueLine, dueLine, noteSigns, readDue } from './due.ts'
import { workToLose } from './holder.ts'
import { compactAtSeam } from './seam.ts'
import { makeScope } from './session.ts'
import { askPart } from './turn.ts'
import { weekLine } from './week-stop.ts'

const event = 'turn.complete'

/**
 * Run at the end of every turn, an agent's too, which it leaves. The week's share is noted however the turn ended. All
 * the rest follows an answer alone: after Esc the person has the word, and after an error a text would begin the next
 * turn that fails. What is to be said goes in as one prompt, and only a turn with nothing to say is a seam. Each part is
 * asked by itself, so that one that breaks silences no other.
 */
export async function noteTurnEnd($: EngineInterface, e: TurnCompleteInput, run: Run): Promise<void> {
  // The state is asked before any file, so that a plain chat costs none.
  if (e.agentId !== undefined || (await workToLose($)) === null) return
  const scope = await makeScope($, run)
  run.know(scope)
  const live = await findLiveSession($, scope)
  if (live === null) return
  const isAnswered = e.reason === 'answer'
  const ask = { event, signal: run.signal }
  const before = await readTold($)
  const week = await askPart($, ask, 'the week', () => weekLine($, scope, live, isAnswered))
  if (!isAnswered) return
  const due = await askPart($, ask, 'what is due', () => dueLine($, scope, live))
  const lines = [week, due?.line ?? null].filter((line) => line !== null)
  if (lines.length > 0) {
    // Not awaited: the answer comes as the new turn starts, and this handler would stay open until then.
    // https://code.claude.com/docs/en/plugins/mods/api, "Start a turn from a background job"
    void submit($, `${opening} ${lines.join('\n')}`, before, await readTold($), () => noteNamed($, scope, live, due))
    return
  }
  await askPart($, ask, 'nothing runs', () => tellNothingRuns($, scope, live))
  await askPart($, ask, 'compact', () => compactAtSeam($, scope, live))
}

/**
 * After the person typed `/orchestra:estimate`: makes a reading of the plan for savings due where one may go out, and names
 * it with what else is due. Below `thorough` the coordinator looks itself. No turn ends behind a command the program
 * answers, and Claude Code runs one that is typed during a turn only after it.
 */
export async function noteEstimateTyped($: EngineInterface, run: Run): Promise<void> {
  if ((await workToLose($)) === null) return
  const scope = await makeScope($, run)
  run.know(scope)
  const live = await findLiveSession($, scope)
  if (live === null || live.session.stoppedAt !== null) return
  const facts = await readDue($, scope, live)
  const { work, plan, session, helpers, log } = facts
  if (session.way !== 'thorough') {
    if (work === null || plan === null || log === null || openParts(plan, { work, session, helpers, log }).length === 0) return
    const told = await readTold($)
    const text = savingsTexts.lookYourself(`${$.plugin.root}/checklists/${savingsChecklist}.md`)
    submitLater($, `${opening} ${text}`, told, told, () => Promise.resolve())
    return
  }
  const asked = savingsTyped(facts)
  if (asked === null) return
  await logLine($, scope, 'savings', { ...asked }, live.work)
  const before = await readTold($)
  const due = await dueLine($, scope, live)
  if (due.line === null) return
  submitLater($, `${opening} ${due.line}`, before, await readTold($), () => noteNamed($, scope, live, due))
}

/** Runs after the handler that read `scope` is over, whose signal says nothing of it then. */
async function noteNamed($: EngineInterface, scope: Scope, { work }: Live, due: DueLine | null): Promise<void> {
  await noteSigns($, { ...scope, signal: new AbortController().signal }, work, due?.signs ?? [])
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
