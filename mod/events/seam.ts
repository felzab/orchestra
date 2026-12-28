// The compaction of the main conversation at a seam, the end of a turn that left nothing to say, and what the coordinator
// reads after any compaction.
import type { EngineInterface, SessionCompactInput, SessionCompactResult } from 'claude-code'
import { ledgerFolder, requestFile, rulingsFile } from '../core/paths.ts'
import type { GoingOn, Run, Scope } from '../core/types.ts'
import { findRunning } from '../io/agents.ts'
import { tellWaiting } from '../io/asked.ts'
import { findLiveSession, type Live } from '../io/at-hand.ts'
import { orFault } from '../io/fault.ts'
import { readOpen } from '../io/ledger.ts'
import { makeScope } from '../io/scope.ts'
import { tellModel } from '../io/tell-model.ts'
import { isOwnWindow } from '../io/window.ts'
import { ran } from '../io/work.ts'
import { sayNextCheck } from '../ops/end-check.ts'
import { progressOf } from '../ops/progress.ts'
import { seamTexts } from '../text/seam.ts'
import { workToLose } from './holder.ts'

/** What the answer of an agent at work, and the turn that weighs it, may add to the context. */
const perAnswer = 21_000
/** Above this the conversation is compacted in the window that orchestra set, long before that window is full. */
const ownLimit = 300_000
/** From the end of the turn to the compaction, which Claude Code refuses while a hook of that turn still runs. */
const pause = 1_000

/** Whether an attempt failed or left the context as large, and it was not below both figures since. */
let hasTried = false
/** How often the pages were named, by which an attempt sees whether its compaction had them named. */
let timesTold = 0

/** Sets the timer from which the conversation is compacted, where that is due, and returns. */
export async function compactAtSeam($: EngineInterface, scope: Scope, live: Live): Promise<void> {
  const turns = await $.session.turns()
  if (!(await isDue($, scope, live))) return
  $.clock.after(pause, () => {
    void compact($, scope, live, turns)
  })
}

/**
 * Judges all of it once more and then compacts, but not where another turn has begun since the `turns` that were counted,
 * however that one began or ended. What Claude Code says of a session is `busy` also while an agent alone works, so it
 * tells nothing here. It throws nothing.
 */
async function compact($: EngineInterface, scope: Scope, live: Live, turns: number): Promise<void> {
  // The handler's own signal says nothing of a call that outlives it.
  const { signal } = new AbortController()
  await orFault($, { event: 'turn.complete', signal }, seamTexts.compact, async () => {
    if (!(await isDue($, { ...scope, signal }, live)) || (await $.session.turns()) !== turns) return
    hasTried = true
    const before = timesTold
    await $.command.run({ command: 'compact' })
    hasTried = await isFull($, (await findRunning($, live.work, live.folder)).agents.length)
    // Claude Code's built-in guard passes over the hook on `session.compact` on a company's login: docs/platform.md, D2.
    if (timesTold === before && !hasTried) await tellPages($, scope, live)
  })
}

async function isDue($: EngineInterface, scope: Scope, live: Live): Promise<boolean> {
  const { agents } = await findRunning($, live.work, live.folder)
  if (!(await isFull($, agents.length))) {
    hasTried = false
    return false
  }
  return !hasTried && !(await waitsForCoordinator($, scope, live.work, agents.map(({ name }) => name)))
}

/**
 * Whether the context has passed one of the two figures, with what the agents at work will add to it. Where the person
 * switched compaction off, there is none.
 */
async function isFull($: EngineInterface, atWork: number): Promise<boolean> {
  const { breakdown } = (await $.session.usage({ breakdown: 'summary' })).context
  if (breakdown?.autoCompactThreshold === undefined) return false
  const { totalTokens, autoCompactThreshold } = breakdown
  if (totalTokens + atWork * perAnswer > autoCompactThreshold) return true
  return totalTokens > ownLimit && (await isOwnWindow($))
}

/**
 * Whether an agent at work waits for the coordinator's answer. For the question of one that has ended nobody waits: the
 * ledger holds it, which the text after a compaction names.
 */
async function waitsForCoordinator($: EngineInterface, scope: Scope, work: string, atWork: readonly string[]): Promise<boolean> {
  const { items } = await readOpen($, scope, work)
  return items.some(({ kind, holder, agent = '' }) => kind === 'question' && holder === 'coordinator' && atWork.includes(agent))
}

/**
 * Lets a compaction run, and then has the coordinator of a live session read its pages again in whichever turn or request
 * comes next. It begins no turn. The one at a seam comes by here too, as one the person typed. One of an agent's
 * and one made ahead change nothing here.
 */
export async function answerCompact(
  $: EngineInterface,
  e: SessionCompactInput,
  run: GoingOn<SessionCompactInput, SessionCompactResult>,
): Promise<SessionCompactResult> {
  const compacted = await run.goOn(e)
  if (e.trigger !== 'precompute' && compacted.skip === undefined && e.agentId === undefined) await tellCoordinator($, run)
  return compacted
}

async function tellCoordinator($: EngineInterface, run: Run): Promise<void> {
  // The state is asked before any file, so that a plain chat costs none.
  if ((await workToLose($)) === null) return
  const scope = await makeScope($, run)
  run.know(scope)
  const live = await findLiveSession($, scope)
  if (live !== null) await tellPages($, scope, live)
}

/**
 * Names the start's page and the person's words in a row of the conversation, and behind them the call that has the work
 * checked and the page that waits for the person's answers.
 */
async function tellPages($: EngineInterface, scope: Scope, live: Live): Promise<void> {
  const { folder } = live
  const { text } = ran([
    seamTexts.goOnBy(`${$.plugin.root}/skills/start/SKILL.md`, requestFile(folder), rulingsFile(folder), ledgerFolder(folder)),
    // The page counts for more than the call, which `end` gives too.
    await sayNextCheck($, scope, progressOf($, scope.place.workspace, live), live.kind).catch(() => null),
    await tellWaiting($, scope, live),
  ])
  await tellModel($, text)
  timesTold += 1
}
