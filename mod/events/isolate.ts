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
import { readJson } from '../io/store.ts'
import { makeTree, remakeTree } from '../io/tree-fallback.ts'
import { branchOf, findNoted, noteTree } from '../io/tree-record.ts'
import { setUpTree } from '../io/tree-setup.ts'
import { findWorkspace, spellPath } from '../io/workspace.ts'
import { isolateSteps } from '../text/isolate.ts'
import { findLiveSession } from './dispatch.ts'
import { workToLose } from './holder.ts'
import { makeScope } from './session.ts'

/** The folder of Claude Code's own trees and of orchestra's, as the project's git is told to pass it over. */
const treesLine = '.claude/worktrees/'

type Made = Awaited<ReturnType<typeof makeTree>>

/** What the making of a tree asks of the modules beside it. Built by a function that takes `$`. */
export interface TreeSteps {
  readonly setUpTree: (scope: Scope, tree: AgentTree) => Promise<unknown>
  readonly makeTree: (scope: Scope, agentId: string) => Promise<Made>
  readonly remakeTree: (scope: Scope, agent: Helper) => Promise<Made>
}

function treeSteps($: EngineInterface): TreeSteps {
  return {
    setUpTree: (scope, tree) => setUpTree($, scope, tree),
    makeTree: (scope, agentId) => makeTree($, scope, agentId),
    remakeTree: (scope, agent) => remakeTree($, scope, agent),
  }
}

/**
 * The tree Claude Code makes, noted in the log and set up for the agent, or one of orchestra's own where Claude Code can
 * make none, which `makeTree` or `remakeTree` gives back noted and set up already. Where that gives a refusal, the answer
 * is a `deny` with it, after the reason of `goOn` where that refused. It may take minutes: a handler of 200 seconds was
 * let run to its end. A message to an agent that has ended raises this event again within one process only where its tree
 * was orchestra's own and is gone, and in a new process each time.
 */
export async function answerIsolate(
  $: EngineInterface,
  e: VcsIsolateInput,
  run: GoingOn<VcsIsolateInput, VcsIsolateResult>,
  steps: TreeSteps = treeSteps($),
): Promise<VcsIsolateResult> {
  const { agentId } = e
  // The state is asked before any file, so that a plain chat costs none.
  if (e.for !== 'agent' || agentId === undefined || (await workToLose($)) === null) return run.goOn(e)
  const scope = await makeScope($, run)
  run.know(scope)
  const live = await findLiveSession($, scope)
  if (live === null) return run.goOn(e)

  const record = await findRecord($, scope, agentId)
  const tree = record?.tree ?? null
  if (record !== null && tree !== null) {
    // A set-up here would count what the agent left in the tree as the set-up's own.
    if (await $.fs.exists(`${tree}/.git`)) return { path: tree, vcs: 'orchestra', branch: record.branch ?? undefined }
    return answerWith(await steps.remakeTree(scope, record))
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
    const { path, branch = branchOf(agentId), revision: commit = null } = given
    const made: AgentTree = { agentId, path: await spellPath($, path), branch, commit }
    await orFault($, scope, e, isolateSteps.noteTree, () => noteTree($, scope, made))
    await steps.setUpTree(scope, made)
    return given
  }
  if (given !== null && !(await hasGit())) return given
  return answerWith(await steps.makeTree(scope, agentId), given?.deny)
}

/** The record of the agent of this id, or `null` where none holds it, as for one that starts now. */
async function findRecord($: EngineInterface, scope: Scope, agentId: string): Promise<Helper | null> {
  const started = await findStarted($, agentId)
  if (started.kind === 'missing') return null
  const found =
    started.kind === 'unreadable'
      ? started
      : await readJson($, recordFile(workFolder(scope.place.roots, started.value.work), started.value.name), asHelper)
  if (found.kind === 'unreadable') throw new StepFailed(isolateSteps.readRecord, new Error(found.file.cause))
  return found.kind === 'found' ? found.value : null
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
    const place: FaultPlace = { event: 'vcs.isolate', operation: null, tool: null, agentId, payload: e }
    showFault($, place, await recordFault($, scope, new StepFailed(step, error), place))
  }
}
