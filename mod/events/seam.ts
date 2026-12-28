// The compaction of the main conversation at a seam, the end of a turn that left nothing to say, and what the coordinator
// reads after any compaction.
import type { EngineInterface, SessionCompactInput, SessionCompactResult } from 'claude-code'
import { StepFailed } from '../core/fault.ts'
import { ledgerFolder, planFile, requestFile, rulingsFile, workFolder } from '../core/paths.ts'
import { asHelper, asPlan, type LedgerEntry } from '../core/records.ts'
import { isSimple } from '../core/simple.ts'
import type { GoingOn, Scope } from '../core/types.ts'
import { findRunning, findStarted, recordFile } from '../io/agents.ts'
import { tellWaiting } from '../io/asked.ts'
import { findLiveSession, type Live } from '../io/holder.ts'
import { readOpen } from '../io/ledger.ts'
import { changeJson, readJson } from '../io/store.ts'
import { isOwnWindow } from '../io/window.ts'
import { ran } from '../io/work.ts'
import type { Run } from '../ops/do.ts'
import { sayNextCheck } from '../ops/end-simple.ts'
import { findUnread } from '../ops/end-waiting.ts'
import { endSteps } from '../text/report.ts'
import { seamTexts } from '../text/seam.ts'
import { workToLose } from './holder.ts'
import { makeScope, scopeFor } from './session.ts'
import { askPart } from './turn.ts'

/** What the report of an agent at work, and the turn that judges it, may add to the context. */
const perReport = 21_000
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
  await askPart($, { event: 'turn.complete', signal }, seamTexts.compact, async () => {
    if (!(await isDue($, { ...scope, signal }, live)) || (await $.session.turns()) !== turns) return
    hasTried = true
    const before = timesTold
    await $.command.run({ command: 'compact' })
    hasTried = await isFull($, live)
    // Claude Code's built-in guard passes over the hook on `session.compact` on a company's login: docs/platform.md, D2.
    if (timesTold === before && !hasTried) await tellPages($, scope, live)
  })
}

async function isDue($: EngineInterface, scope: Scope, live: Live): Promise<boolean> {
  if (!(await isFull($, live))) {
    hasTried = false
    return false
  }
  return !hasTried && !(await waitsForCoordinator($, scope, live))
}

/** Whether the context has passed one of the two figures. Where the person switched compaction off, there is none. */
async function isFull($: EngineInterface, { work, folder }: Live): Promise<boolean> {
  const { breakdown } = (await $.session.usage({ breakdown: 'summary' })).context
  if (breakdown?.autoCompactThreshold === undefined) return false
  const { totalTokens, autoCompactThreshold } = breakdown
  const { agents } = await findRunning($, work, folder)
  if (totalTokens + agents.length * perReport > autoCompactThreshold) return true
  return totalTokens > ownLimit && (await isOwnWindow($))
}

/**
 * Whether a report of this session is not judged yet, or an agent at work waits for the coordinator's answer. For the
 * question of one that has ended and was judged nobody waits: the ledger holds it, which the text after a compaction names.
 */
async function waitsForCoordinator(
  $: EngineInterface,
  scope: Scope,
  live: Live,
): Promise<boolean> {
  const [{ items: entries }, { agents }] = await Promise.all([
    readOpen($, scope, live.work),
    findRunning($, live.work, live.folder),
  ])
  const isAsking = ({ kind, holder, agent }: LedgerEntry): boolean =>
    kind === 'question' && holder === 'coordinator' && agents.some(({ name }) => name === agent)
  if (entries.some(isAsking)) return true
  return (await findUnread($, live)).items.length > 0
}

/**
 * Lets a compaction run, and then has the coordinator of a live session read its pages again in whichever turn or request
 * comes next. It begins no turn. The one at a seam comes by here too, as one the person typed. One of an agent's is noted
 * in its record, since its definition alone has the agent read its pages again. One made ahead changes nothing yet.
 */
export async function answerCompact(
  $: EngineInterface,
  e: SessionCompactInput,
  run: GoingOn<SessionCompactInput, SessionCompactResult>,
): Promise<SessionCompactResult> {
  const compacted = await run.goOn(e)
  if (e.trigger === 'precompute' || compacted.skip !== undefined) return compacted
  if (e.agentId === undefined) await tellCoordinator($, run)
  else await markCompacted($, e.agentId, run)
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
 * Names the pages in a row of the conversation, the one on planning too while the work plans, and behind them the call that
 * has a work without a plan checked and the page that waits for the person's answers.
 */
async function tellPages($: EngineInterface, scope: Scope, live: Live): Promise<void> {
  const { folder, kind } = live
  const plan = await readJson($, planFile(folder), asPlan)
  const guide = ['coordinator', 'goals', 'method', 'traps', ...(kind === 'plan' ? ['planning'] : [])]
  const beside = [requestFile(folder), rulingsFile(folder), ledgerFolder(folder)] as const
  // Without a plan the start's own page is all there is to go by.
  const isBySelf = plan.kind === 'missing' && isSimple(live, null)
  const { text } = ran([
    isBySelf
      ? seamTexts.goOnBy(`${$.plugin.root}/skills/start/SKILL.md`, ...beside)
      : seamTexts.readAgain(guide.map((page) => `${$.plugin.root}/guide/${page}.md`), ...beside),
    // The pages count for more than the call, which `end` gives too.
    await sayNextCheck($, scope, live).catch(() => null),
    await tellWaiting($, scope, live),
  ])
  await $.session.append({ message: { type: 'user', content: [{ type: 'text', text }] } })
  timesTold += 1
}

/** Where another conversation has taken the folder since the agent was sent out, nothing is written, and it is no fault. */
async function markCompacted($: EngineInterface, agentId: string, run: Run): Promise<void> {
  const found = await findStarted($, agentId)
  if (found.kind === 'unreadable') throw new StepFailed(endSteps.findAgent, new Error(found.file.cause))
  if (found.kind === 'missing') return
  const { work, name, conversation } = found.value
  const scope = scopeFor($, await makeScope($, run), conversation)
  run.know(scope)
  const path = recordFile(workFolder(scope.place.roots, work), name)
  const { kind } = await changeJson($, scope, path, asHelper, (old) => (old === null ? null : { isCompacted: true }))
  if (kind !== 'written' && kind !== 'stopped') throw new StepFailed(endSteps.writeRecord, new Error(kind))
}
