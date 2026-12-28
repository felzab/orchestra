// The making of a tree, before the agent that works in it takes its first turn.
import type { EngineInterface, VcsIsolateInput, VcsIsolateResult } from 'claude-code'
import { type FaultPlace, StepFailed } from '../core/fault.ts'
import { workFolder } from '../core/paths.ts'
import { asHelper, type Helper } from '../core/records.ts'
import type { AgentTree, GoingOn, Scope } from '../core/types.ts'
import { findStarted, recordFile } from '../io/agents.ts'
import { excludeLines } from '../io/exclude-line.ts'
import { recordFault, showFault } from '../io/fault.ts'
import { historyOf } from '../io/history.ts'
import { findLiveSession } from '../io/holder.ts'
import { readJson } from '../io/store.ts'
import { makeTree, remakeTree } from '../io/tree-fallback.ts'
import { branchOf, findNoted, noteTree } from '../io/tree-record.ts'
import { noteStanding, setUpTree } from '../io/tree-setup.ts'
import { askGit, commitToRead } from '../io/left-work.ts'
import { findWorkspace, spellPath } from '../io/workspace.ts'
import { isolateSteps } from '../text/isolate.ts'
import { treeSetupTexts } from '../text/tree-setup.ts'
import { workToLose } from './holder.ts'
import { makeScope } from './session.ts'

/** The folder of Claude Code's own trees and of orchestra's, as the project's git is told to pass it over. */
const treesLine = '.claude/worktrees/'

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

type BeforeSetUp = (tree: AgentTree) => Promise<void>

/** What the making of a tree asks of the modules beside it. Built by a function that takes `$`. */
export interface TreeSteps {
  readonly setUpTree: (scope: Scope, tree: AgentTree) => Promise<void>
  /** Each of the two takes what is done in the tree before its set-up. */
  readonly makeTree: (scope: Scope, agentId: string, beforeSetUp: BeforeSetUp) => Promise<Made>
  readonly remakeTree: (scope: Scope, agent: Helper, beforeSetUp: BeforeSetUp) => Promise<Made>
}

function treeSteps($: EngineInterface): TreeSteps {
  return {
    setUpTree: (scope, tree) => setUpTree($, scope, tree),
    makeTree: (scope, agentId, beforeSetUp) => makeTree($, scope, agentId, beforeSetUp),
    remakeTree: (scope, agent, beforeSetUp) => remakeTree($, scope, agent, beforeSetUp),
  }
}

/**
 * The tree Claude Code makes, noted in the log and set up for the agent, or one of orchestra's own where Claude Code can
 * make none, which `makeTree` or `remakeTree` gives back noted and set up already. Where that gives a refusal, the answer
 * is a `deny` with it, after the reason of `goOn` where that refused. It may take minutes: a handler of 200 seconds was
 * let run to its end. Where the agent's order names a commit, the tree is brought to it before its set-up. A message to an
 * agent that has ended raises this event again within one process only where its tree was orchestra's own and is gone, and
 * in a new process each time.
 */
export async function answerIsolate(
  $: EngineInterface,
  e: VcsIsolateInput,
  run: GoingOn<VcsIsolateInput, VcsIsolateResult>,
  steps: TreeSteps = treeSteps($),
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
    const { record, folder } = known
    // A set-up here would count what the agent left in the tree as the set-up's own.
    if (await $.fs.exists(`${tree}/.git`)) return { path: tree, vcs: 'orchestra', branch: record.branch ?? undefined }
    const read = await commitToRead($, folder, record.name)
    return answerWith(await steps.remakeTree(scope, record, (made) => bringTo($, scope, e, made, read)))
  }
  // An agent of nobody's record that has had a tree before: whether it can go on is Claude Code's to say.
  if ((await findNoted($, live.folder, agentId)) !== null) return run.goOn(e)

  await orFault($, scope, e, isolateSteps.exclude, async () => {
    const written = await excludeLines($, scope, [treesLine])
    if (written?.kind === 'held' || written?.kind === 'unreadable') throw new Error(written.kind)
  })
  const { workspace } = scope.place
  const hasGit = async (): Promise<boolean> => (await historyOf($, workspace)).git === 'yes'
  // `head` is what the shell's folder stands on, which may be another agent's tree by a `cd`.
  const isAtSession = e.base === 'head' && (await findWorkspace($, e.from)).path === workspace
  const given = isAtSession || !(await hasGit()) ? await run.goOn(e) : null
  if (given?.path !== undefined) {
    const { path, branch = branchOf(agentId), revision = null } = given
    const made: AgentTree = { agentId, path: await spellPath($, path), branch, commit: revision }
    await orFault($, scope, e, isolateSteps.noteTree, () => noteTree($, scope, made))
    await bringTo($, scope, e, made, commit)
    await steps.setUpTree(scope, made)
    return given
  }
  if (given !== null && !(await hasGit())) return given
  const made = await steps.makeTree(scope, agentId, (one) => bringTo($, scope, e, one, commit))
  return answerWith(made, given?.deny)
}

/**
 * Brings a fresh tree to the commit its agent is to read, on no branch. Where that fails the agent still starts, and finds
 * the difference itself, since it compares the two first. A private file that was copied into the tree may be one the
 * `.gitignore` of that commit does not name, so what stands there by then is written down as not the agent's.
 */
async function bringTo(
  $: EngineInterface,
  scope: Scope,
  e: VcsIsolateInput,
  tree: AgentTree,
  commit: string | null,
): Promise<void> {
  if (commit === null) return
  await orFault($, scope, e, isolateSteps.toCommit, async () => {
    const args = ['-c', 'core.longpaths=true', 'switch', '--detach', commit]
    await askGit($, tree.path, args, { timeoutMs: longest })
  })
  await orFault($, scope, e, treeSetupTexts.keep, () => noteStanding($, scope, tree))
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

/** The answer with a tree of orchestra's own, or with why there is none, behind Claude Code's own `reason`. */
function answerWith(made: Made, reason?: string): VcsIsolateResult {
  if ('refusal' in made) return { deny: reason === undefined ? made.refusal : `${reason}\n${made.refusal}` }
  const { path, branch, commit } = made
  return { path, vcs: 'orchestra', branch, revision: commit ?? undefined }
}

/** Runs a step whose failure keeps no agent from its tree: it is one fault, which the person is told of. */
async function orFault(
  $: EngineInterface,
  scope: Scope,
  e: VcsIsolateInput,
  step: string,
  run: () => Promise<void>,
): Promise<void> {
  try {
    await run()
  } catch (error) {
    // Claude Code has given up on the handler, and its calls reject for that alone.
    if (scope.signal.aborted) throw error
    const agentId = e.agentId ?? null
    const place: FaultPlace = { event: 'vcs.isolate', operation: null, tool: null, agentId }
    showFault($, place, await recordFault($, scope, new StepFailed(step, error), place))
  }
}
