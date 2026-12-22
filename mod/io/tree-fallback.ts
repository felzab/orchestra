// The trees orchestra makes itself: where Claude Code can make none, and where a recorded one is gone.
import type { EngineInterface } from 'claude-code'
import { findOpenSession } from '../core/holder.ts'
import { workFile, workFolder } from '../core/paths.ts'
import { asHelper, asWork, type Helper } from '../core/records.ts'
import type { AgentTree, JsonValue, Scope } from '../core/types.ts'
import { treeFallbackTexts } from '../text/tree-fallback.ts'
import { findStarted, recordFile } from './agents.ts'
import { git } from './git.ts'
import { historyOf } from './history.ts'
import { look } from './holder.ts'
import { changeJson, readJson } from './store.ts'
import { branchOf, noteTree } from './tree-record.ts'
import { setUpNote, setUpTree } from './tree-setup.ts'
import { spellPath } from './workspace.ts'

/** Ten minutes, the most Claude Code gives a call. */
const makingLimit = 10 * 60 * 1000

/** Why git made no tree, in its own words. */
interface NoTree {
  readonly refusal: string
}

/** What an agent whose tree was made anew is still to be told, by its id. */
const notes = new Map<string, string>()

/**
 * Makes a tree for the agent of this id at the session's commit. It comes back noted in the log and set up, so its caller
 * calls neither `noteTree` nor `setUpTree` for it.
 */
export async function makeTree($: EngineInterface, scope: Scope, agentId: string): Promise<AgentTree | NoTree> {
  const planned = await planTree($, scope, agentId)
  await noteTree($, scope, planned.tree)
  const made = await addPlanned($, scope, planned)
  if (!('refusal' in made)) await setUpTree($, scope, made)
  return made
}

/** The same tree, neither noted nor set up, for past a fault. One that stands already, as where its set-up broke, is it. */
export async function makePlainTree($: EngineInterface, scope: Scope, agentId: string): Promise<AgentTree | NoTree> {
  const planned = await planTree($, scope, agentId)
  if (await $.fs.exists(`${planned.tree.path}/.git`)) return planned.tree
  return addPlanned($, scope, planned)
}

/**
 * Makes the agent's recorded tree anew at its path and on its branch, or on a new branch of that name where that is gone,
 * as after a landing. It too comes back noted in the log and set up, and the agent's next turn begins with a note on it.
 */
export async function remakeTree($: EngineInterface, scope: Scope, agent: Helper): Promise<AgentTree | NoTree> {
  const { agentId = null, tree: path = null } = agent
  if (agentId === null || path === null) throw new Error('no tree is recorded')
  const branch = agent.branch ?? branchOf(agentId)
  const { workspace } = scope.place
  const hasBranch = (await commitOf($, workspace, `refs/heads/${branch}`)) !== null
  const tree: AgentTree = { agentId, path, branch, commit: null, isOurs: true }
  const made = hasBranch ? await addAgain($, scope, tree) : await addAnew($, scope, agent, tree)
  if ('refusal' in made) return made
  const note = hasBranch ? treeFallbackTexts.again(branch) : treeFallbackTexts.anew(branch)
  notes.set(agentId, note)
  await setUpTree($, scope, made)
  // A message has no result that could name a set-up that went wrong, as that of a dispatch does.
  const setUp = await setUpNote($, scope, agentId)
  if (setUp !== null) notes.set(agentId, `${note}\n\n${setUp}`)
  return made
}

/** The note for the agent of this id whose turn begins, or `null`. It is given once. */
export function takeNote(agentId: string): string | null {
  const note = notes.get(agentId) ?? null
  notes.delete(agentId)
  return note
}

/** On its own branch, whose log line and record stand from before. */
async function addAgain($: EngineInterface, scope: Scope, tree: AgentTree): Promise<AgentTree | NoTree> {
  const { path, branch } = tree
  const { workspace } = scope.place
  // `--force` is for a folder git still lists, and would also give one branch to two checkouts.
  const listed = await git($, workspace, ['worktree', 'list', '--porcelain'])
  if (listed === 'missing') return { refusal: treeFallbackTexts.gitMissing }
  if (listed.exitCode !== 0) return { refusal: listed.stderr.trim() }
  const holder = listed.stdout.split('\n\n').find((one) => one.split('\n').includes(`branch refs/heads/${branch}`))
  const holding = /^worktree (.*)$/m.exec(holder ?? '')?.[1]
  if (holding !== undefined && (await spellPath($, holding)) !== path) {
    return { refusal: treeFallbackTexts.elsewhere(branch, holding) }
  }
  // The lock Claude Code left where its process was killed while the agent worked. Without one git only says so.
  await git($, workspace, ['worktree', 'unlock', path])
  return add($, scope, tree, ['--force', path, branch])
}

/** On a new branch, at the commit the session's checkout stands on, which the log and the record then name. */
async function addAnew(
  $: EngineInterface,
  scope: Scope,
  { name }: Helper,
  gone: AgentTree,
): Promise<AgentTree | NoTree> {
  const { agentId, path, branch } = gone
  const commit = await commitOf($, scope.place.workspace, 'HEAD')
  const tree = { ...gone, commit }
  await noteTree($, scope, tree)
  const started = await findStarted($, agentId)
  if (started.kind !== 'found') throw new Error(started.kind)
  const file = recordFile(workFolder(scope.place.roots, started.value.work), name)
  const isTree = (one: JsonValue): boolean =>
    typeof one === 'object' && one !== null && 'kind' in one && one.kind === 'tree' && one.path === path
  const written = await changeJson($, scope, file, asHelper, (old) =>
    old === null
      ? null
      : { created: [...(old.created ?? []).filter((one) => !isTree(one)), { kind: 'tree', path, commit }] },
  )
  if (written.kind !== 'written') throw new Error(written.kind)
  return add($, scope, tree, ['--force', '-b', branch, path, commit ?? 'HEAD'])
}

interface Planned {
  readonly tree: AgentTree
  /** What git is to start it from: the commit, and where the name stands for none that name, which git then refuses. */
  readonly start: string
}

/** The tree of a new agent under the main checkout, at the last commit of the session's branch. */
async function planTree($: EngineInterface, scope: Scope, agentId: string): Promise<Planned> {
  const { workspace, roots } = scope.place
  const history = await historyOf($, workspace)
  const main = history.git === 'yes' ? history.mainCheckout : null
  const root = main === null ? workspace : await spellPath($, main)
  const standing = await look($, scope)
  const work =
    standing.kind === 'holds' ? await readJson($, workFile(workFolder(roots, standing.held.work)), asWork) : null
  const branch = work?.kind === 'found' ? (findOpenSession(work.value)?.branch ?? null) : null
  // Without a recorded branch, what the session's checkout stands on.
  const start = branch === null ? 'HEAD' : `refs/heads/${branch}`
  const commit = await commitOf($, workspace, start)
  const path = `${root}/.claude/worktrees/agent-${agentId}`
  return { tree: { agentId, path, branch: branchOf(agentId), commit, isOurs: true }, start: commit ?? start }
}

function addPlanned($: EngineInterface, scope: Scope, { tree, start }: Planned): Promise<AgentTree | NoTree> {
  return add($, scope, tree, ['-b', tree.branch, tree.path, start])
}

async function add(
  $: EngineInterface,
  scope: Scope,
  tree: AgentTree,
  args: readonly string[],
): Promise<AgentTree | NoTree> {
  try {
    const answer = await git($, scope.place.workspace, ['worktree', 'add', ...args], { timeoutMs: makingLimit })
    if (answer === 'missing') return { refusal: treeFallbackTexts.gitMissing }
    return answer.exitCode === 0 ? tree : { refusal: answer.stderr.trim() }
  } catch (error) {
    // It outlasted its time. What it left stands noted, and nothing is deleted here.
    return { refusal: treeFallbackTexts.unfinished(tree.path, error instanceof Error ? error.message : String(error)) }
  }
}

/** The commit a name stands for, or `null`. */
async function commitOf($: EngineInterface, folder: string, name: string): Promise<string | null> {
  const answer = await git($, folder, ['rev-parse', '--verify', '--quiet', name])
  return answer === 'missing' || answer.exitCode !== 0 ? null : answer.stdout.trim()
}
