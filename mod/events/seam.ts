// The compaction of the main conversation at a seam, the end of a turn that left nothing to say, and what the coordinator
// reads after any compaction.
import type { EngineInterface, SessionCompactInput, SessionCompactResult } from 'claude-code'
import { StepFailed } from '../core/fault.ts'
import { agentsFolder, ledgerFolder, logFolder, reportFile, rulingsFile, workFolder } from '../core/paths.ts'
import { asHelper, asLogLine, isOfKind } from '../core/records.ts'
import type { GoingOn, Scope } from '../core/types.ts'
import { findRunning, findStarted, recordFile } from '../io/agents.ts'
import { findLiveSession, type Live } from '../io/holder.ts'
import { readOpen } from '../io/ledger.ts'
import { changeJson, readEntries, readLines } from '../io/store.ts'
import { isOwnWindow } from '../io/window.ts'
import type { Run } from '../ops/do.ts'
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

/** Whether an attempt was made since the context was last below both figures. */
let hasTried = false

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
    await $.command.run({ command: 'compact' })
  })
}

async function isDue($: EngineInterface, scope: Scope, live: Live): Promise<boolean> {
  const { agents } = await findRunning($, live.work, live.folder)
  const running = agents.map(({ name }) => name)
  if (!(await isFull($, running.length))) {
    hasTried = false
    return false
  }
  return !hasTried && !(await waitsForCoordinator($, scope, live, running))
}

/** Whether the context has passed one of the two figures. Where the person switched compaction off, there is none. */
async function isFull($: EngineInterface, reports: number): Promise<boolean> {
  const { breakdown } = (await $.session.usage({ breakdown: 'summary' })).context
  if (breakdown?.autoCompactThreshold === undefined) return false
  const { totalTokens, autoCompactThreshold } = breakdown
  if (totalTokens + reports * perReport > autoCompactThreshold) return true
  return totalTokens > ownLimit && (await isOwnWindow($))
}

/** Whether a report of this session is not judged yet, or an agent's question waits for the coordinator's answer. */
async function waitsForCoordinator(
  $: EngineInterface,
  scope: Scope,
  { work, folder, session }: Live,
  running: readonly string[],
): Promise<boolean> {
  const { items: entries } = await readOpen($, scope, work)
  if (entries.some(({ kind, holder }) => kind === 'question' && holder === 'coordinator')) return true
  const [agents, log] = await Promise.all([
    readEntries($, agentsFolder(folder), asHelper),
    readLines($, logFolder(folder), asLogLine),
  ])
  for (const { value } of agents.items) {
    const { name, rounds = 1 } = value
    if (value.session !== session.name || running.includes(name)) continue
    if (log.items.some((line) => isOfKind(line, 'judged') && line.agent === name && line.round === rounds)) continue
    if (await $.fs.exists(reportFile(folder, name, rounds))) return true
  }
  return false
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
  if (e.agentId === undefined) await tellPages($, run)
  else await markCompacted($, e.agentId, run)
  return compacted
}

async function tellPages($: EngineInterface, run: Run): Promise<void> {
  // The state is asked before any file, so that a plain chat costs none.
  if ((await workToLose($)) === null) return
  const scope = await makeScope($, run)
  run.know(scope)
  const live = await findLiveSession($, scope)
  if (live === null) return
  const pages = ['coordinator', 'goals', 'method', 'traps'].map((page) => `${$.plugin.root}/guide/${page}.md`)
  const text = seamTexts.readAgain(pages, rulingsFile(live.folder), ledgerFolder(live.folder))
  await $.session.append({ message: { type: 'user', content: [{ type: 'text', text }] } })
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
