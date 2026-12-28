// Which tree belongs to which agent: the one whose id its folder and its branch bear. And which trees stand.
import type { EngineInterface } from 'claude-code'
import { logFolder } from '../core/paths.ts'
import { asLogLine, type Helper, isOfKind } from '../core/records.ts'
import type { AgentTree, AskedTree, Scope, Written } from '../core/types.ts'
import { askLines, git } from './git.ts'
import { logLine } from './log.ts'
import { readLines } from './store.ts'
import { listBranches } from './workspace.ts'

/** The branch of the tree of the agent of this id, as Claude Code names it and orchestra after it. */
export const branchOf = (agentId: string): string => `worktree-agent-${agentId}`

/**
 * Notes in the log that an agent's tree is about to be set up, by its id, since no record knows the tree yet. A commit
 * that is not known is asked of git in the tree.
 */
export async function noteTree($: EngineInterface, scope: Scope, tree: AgentTree): Promise<void> {
  const { agentId, path, branch, isOurs = false } = tree
  const commit = tree.commit ?? (await commitOf($, path, 'HEAD'))
  failOn(await logLine($, scope, 'treeMade', { agentId, path, branch, commit, isOurs }))
}

/**
 * The tree the log in this work's folder names for the agent of this id, or `null`. Of several lines the last counts,
 * since a tree made anew may begin at another commit.
 */
export async function findNoted($: EngineInterface, folder: string, agentId: string): Promise<AgentTree | null> {
  const { items } = await readLines($, logFolder(folder), asLogLine)
  const line = items.flatMap((one) => (isOfKind(one, 'treeMade') && one.agentId === agentId ? [one] : [])).at(-1)
  if (line === undefined) return null
  const { path, branch, commit, isOurs } = line
  return { agentId, path, branch, commit, isOurs }
}

/**
 * The tree of the agent of this id, as the log names it. Where the log names none, its folder and its branch follow from
 * the id: Claude Code names both by it, the tree under the main checkout (docs/platform.md, D24).
 */
export async function treeOf($: EngineInterface, asked: AskedTree): Promise<AgentTree> {
  const { agentId, root, folder } = asked
  const noted = await findNoted($, folder, agentId)
  const path = `${root}/.claude/worktrees/agent-${agentId}`
  return noted ?? { agentId, path, branch: branchOf(agentId), commit: null }
}

/** The tree the agent's record names, or `null` where it never had one. */
export const treeIn = ({ agentId = null, tree = null, branch = null }: Helper): AgentTree | null =>
  agentId === null || tree === null || branch === null ? null : { agentId, path: tree, branch, commit: null }

/**
 * Whether a branch is that of an agent's tree, or one that an earlier version put beside it, as `<branch>-detached`, for
 * what the agent had left on none.
 */
export const isBranchOf = (branch: string, own: string): boolean => branch === own || branch.startsWith(`${own}-detached`)

/** What still stands of an agent's tree. */
interface Standing {
  readonly hasFolder: boolean
  readonly branches: readonly string[]
}

/**
 * Those of which the folder or a branch still stands, with what does. Most agents a work ever had lost both long ago, so one
 * look at all branches comes first. Where git refuses it or does not answer, the folder alone decides.
 */
export async function findStanding<T extends { readonly tree: AgentTree }>(
  $: EngineInterface,
  workspace: string,
  all: readonly T[],
): Promise<readonly (T & Standing)[]> {
  if (all.length === 0) return []
  const { branches } = await listBranches($, workspace).catch(() => ({ branches: [] }))
  const looked = await Promise.all(
    all.map(async (one) => ({
      ...one,
      hasFolder: await $.fs.exists(one.tree.path),
      branches: branches.filter((branch) => isBranchOf(branch, one.tree.branch)),
    })),
  )
  return looked.filter((one) => one.hasFolder || one.branches.length > 0)
}

/** A checkout as `git worktree list` names it. */
interface Listed {
  readonly path: string
  readonly head: string
  /** `null` where it stands on a commit alone. */
  readonly branch: string | null
  /** The reason of its lock, an empty text where none was given, or `null` where it is not locked. */
  readonly lock: string | null
}

/** Each checkout of the repository this folder is the top of, the main one first, and none where it has no `.git`. */
export async function listTrees($: EngineInterface, folder: string): Promise<readonly Listed[]> {
  if (!(await $.fs.exists(`${folder}/.git`))) return []
  const listed: Listed[] = []
  for (const line of await askLines($, folder, ['worktree', 'list', '--porcelain'])) {
    const [, word = '', value = ''] = /^(\S+)(?: (.*))?$/.exec(line) ?? []
    const last = listed.at(-1)
    if (word === 'worktree') listed.push({ path: value, head: '', branch: null, lock: null })
    else if (word === 'HEAD' && last) listed.splice(-1, 1, { ...last, head: value })
    else if (word === 'branch' && last) listed.splice(-1, 1, { ...last, branch: value.replace(/^refs\/heads\//, '') })
    else if (word === 'locked' && last) listed.splice(-1, 1, { ...last, lock: value })
  }
  return listed
}

/** The commit a name stands for in this folder, or `null` where it stands for none, or there is no git or no folder. */
export async function commitOf($: EngineInterface, folder: string, name: string): Promise<string | null> {
  const answer = await git($, folder, ['rev-parse', '--verify', '--quiet', name])
  return answer === 'missing' || answer.exitCode !== 0 ? null : answer.stdout.trim()
}

/** Throws where a write did not go through. Where another conversation took the folder, or none is held, nothing is amiss. */
function failOn(written: Written | null): void {
  if (written !== null && written.kind !== 'written' && written.kind !== 'stopped') throw new Error(written.kind)
}
