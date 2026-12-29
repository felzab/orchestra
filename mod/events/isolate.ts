// The making of a tree, before the agent that works in it takes its first turn.
import type { EngineInterface, VcsIsolateInput, VcsIsolateResult } from 'claude-code'
import { treesLine } from '../core/agent-tree.ts'
import { StepFailed } from '../core/fault.ts'
import { workFolder } from '../core/paths.ts'
import { asHelper, type Helper } from '../core/records.ts'
import type { AgentTree, GoingOn, Scope } from '../core/types.ts'
import { findStarted, recordFile } from '../io/agents.ts'
import { findLiveSession } from '../io/at-hand.ts'
import { excludeLines } from '../io/exclude-line.ts'
import { orFault, type StepAt } from '../io/fault.ts'
import { ask } from '../io/git.ts'
import { historyOf } from '../io/history.ts'
import { makeScope } from '../io/scope.ts'
import { readJson } from '../io/store.ts'
import { makeTree, remakeTree } from '../io/tree-fallback.ts'
import { findNoted } from '../io/tree-record.ts'
import { isolateSteps } from '../text/isolate.ts'
import { workToLose } from './holder.ts'

/** For git's change of a very large tree, as for its making. In milliseconds. */
const longest = 10 * 60 * 1000

/** A start that Claude Code was given and whose tree, if it gets one, was not asked for yet. */
interface Start {
  readonly commit: string | null
  readonly arrived: () => void
}

let onItsWay: Start | null = null
let lastStart = Promise.resolve()
/** The starts that wait or are on their way. */
let inLine = 0
/** Whether a start went on before its turn, so that nobody can say whose the next event is until the line is empty. */
let isUnsure = false

/** How long a start waits for its turn at most, of the 40 seconds a handler has for its own waits. In milliseconds. */
const longestWait = 5000

/**
 * Lets the start of an agent go on to Claude Code by `goOn`, where a work is live, once the one before it has come to
 * `vcs.isolate` or has been answered. That event names neither the call nor the order it belongs to, its agent's id is
 * known only once the spawn has answered (docs/platform.md, D77), and `$.agent` is refused in it: so with one start on its
 * way at a time, the event's is that one. `commit` is the one its order names. No start waits for another's set-up. Where
 * the one before takes too long, as where another plugin asks the person something, the start goes on all the same, and no
 * agent gets a commit until the line is empty: the agent then finds out itself that its tree stands elsewhere.
 */
export async function startInTurn<T>(
  $: EngineInterface,
  signal: AbortSignal,
  commit: string | null,
  goOn: () => Promise<T>,
): Promise<T> {
  if ((await workToLose($)) === null) return goOn()
  const before = lastStart
  let arrived = (): void => undefined
  lastStart = new Promise((resolve) => {
    arrived = resolve
  })
  let isNext = false
  inLine += 1
  try {
    if (inLine > 1 && !isUnsure) {
      if (!(await hasCome($, before))) isUnsure = true
      signal.throwIfAborted()
    }
    isNext = true
    onItsWay = isUnsure ? null : { commit, arrived }
    return await goOn()
  } finally {
    if (onItsWay?.arrived === arrived) onItsWay = null
    // One that was stopped as it waited hands on the turn it waited for, since the start before it is still on its way.
    if (isNext) arrived()
    else void before.then(arrived)
    inLine -= 1
    if (inLine === 0) isUnsure = false
  }
}

/** Whether the turn came within the longest wait. */
async function hasCome($: EngineInterface, turn: Promise<void>): Promise<boolean> {
  const over = new AbortController()
  const late = $.clock.sleep(longestWait, { signal: over.signal }).then(() => false)
  try {
    return await Promise.race([turn.then(() => true), late])
  } finally {
    over.abort()
  }
}

/**
 * The commit that the order of the start on its way names, and lets the next start go on. A workflow's agent that Claude
 * Code runs again asks for a tree without a new start, and would take the commit of a start on its way just then: nothing
 * in the event tells it apart.
 */
function takeStart(): string | null {
  const start = onItsWay
  onItsWay = null
  start?.arrived()
  return start?.commit ?? null
}

type Made = Awaited<ReturnType<typeof makeTree>>

/**
 * The tree orchestra makes for each agent that is to get one while a work is live, which `makeTree` or `remakeTree` gives
 * back noted and set up. Claude Code's own would start at the remote's main branch, unless the person has set
 * `worktree.baseRef`, and it makes none in a folder that got its Git during the session. Where Git refuses, the answer is a
 * `deny` in its words. It may take minutes: a handler of 200 seconds was let run to its end. Where the agent's order names a
 * commit, the tree is brought to it before its set-up. A message to an agent that has ended raises this event again within
 * one process only where its tree is gone, and in a new process each time.
 */
export async function answerIsolate(
  $: EngineInterface,
  e: VcsIsolateInput,
  run: GoingOn<VcsIsolateInput, VcsIsolateResult>,
): Promise<VcsIsolateResult> {
  const { agentId } = e
  if (e.for !== 'agent' || agentId === undefined) return run.goOn(e)
  // Before anything is waited for, since the next start goes on only then.
  const commit = takeStart()
  // The state is asked before any file, so that a plain chat costs none.
  if ((await workToLose($)) === null) return run.goOn(e)
  const scope = await makeScope($, run)
  run.know(scope)
  const live = await findLiveSession($, scope)
  if (live === null) return run.goOn(e)

  const known = await findRecord($, scope, agentId)
  const tree = known?.record.tree ?? null
  if (known !== null && tree !== null) {
    const { record } = known
    if (await $.fs.exists(`${tree}/.git`)) return { path: tree, vcs: 'orchestra', branch: record.branch ?? undefined }
    return answerWith(await remakeTree($, scope, record, (made) => bringTo($, scope, e, made, record.reads ?? null)))
  }
  // An agent of nobody's record that has had a tree before: whether it can go on is Claude Code's to say.
  if ((await findNoted($, live.folder, agentId)) !== null) return run.goOn(e)
  // Without Git there is no tree to make, and Claude Code says so.
  if ((await historyOf($, scope.place.workspace)).git !== 'yes') return run.goOn(e)

  await orFault($, stepAt(scope, e), isolateSteps.exclude, async () => {
    const written = await excludeLines($, scope, [treesLine])
    if (written?.kind === 'held' || written?.kind === 'unreadable') throw new Error(written.kind)
  })
  return answerWith(await makeTree($, scope, agentId, (made) => bringTo($, scope, e, made, commit)))
}

/**
 * Brings a fresh tree to the commit its agent is to read, on no branch. Where that fails the agent still starts, and finds
 * the difference itself, since it compares the two first.
 */
async function bringTo(
  $: EngineInterface,
  scope: Scope,
  e: VcsIsolateInput,
  tree: AgentTree,
  commit: string | null,
): Promise<void> {
  if (commit === null) return
  await orFault($, stepAt(scope, e), isolateSteps.toCommit, async () => {
    const args = ['-c', 'core.longpaths=true', 'switch', '--detach', commit]
    await ask($, tree.path, args, { timeoutMs: longest })
  })
}

/** The record of the agent of this id and the folder of its work, or `null` where none holds it, as for one that starts now. */
async function findRecord(
  $: EngineInterface,
  scope: Scope,
  agentId: string,
): Promise<{ readonly record: Helper; readonly folder: string } | null> {
  const started = await findStarted($, agentId)
  if (started.kind === 'missing') return null
  if (started.kind === 'unreadable') throw new StepFailed(isolateSteps.readRecord, new Error(started.file.cause))
  const folder = workFolder(scope.place.roots, started.value.work)
  const found = await readJson($, recordFile(folder, started.value.name), asHelper)
  if (found.kind === 'unreadable') throw new StepFailed(isolateSteps.readRecord, new Error(found.file.cause))
  return found.kind === 'found' ? { record: found.value, folder } : null
}

/** The answer with the tree, or with why there is none. */
function answerWith(made: Made): VcsIsolateResult {
  if ('refusal' in made) return { deny: made.refusal }
  const { path, branch, commit } = made
  return { path, vcs: 'orchestra', branch, revision: commit ?? undefined }
}

/** Where a step runs whose failure keeps no agent from its tree. */
const stepAt = (scope: Scope, { agentId }: VcsIsolateInput): StepAt => ({
  event: 'vcs.isolate',
  agentId: agentId ?? null,
  scope,
  signal: scope.signal,
})
