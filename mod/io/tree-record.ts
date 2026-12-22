// Which tree belongs to which agent: the one whose id its folder and its branch bear.
import type { EngineInterface } from 'claude-code'
import { logFolder, workFolder } from '../core/paths.ts'
import { asHelper, asLogLine, isOfKind } from '../core/records.ts'
import type { AgentTree, AskedTree, Scope, Written } from '../core/types.ts'
import { recordFile } from './agents.ts'
import { git } from './git.ts'
import { logLine } from './log.ts'
import { changeJson, readJson, readLines } from './store.ts'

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
export async function treeOf($: EngineInterface, _scope: Scope, asked: AskedTree): Promise<AgentTree> {
  const { agentId, root, folder } = asked
  const noted = await findNoted($, folder, agentId)
  const path = `${root}/.claude/worktrees/agent-${agentId}`
  return noted ?? { agentId, path, branch: branchOf(agentId), commit: null }
}

/**
 * Writes the last commit of the agent's branch into its record: at its report, its landing and its discard. It is asked of
 * the branch, since the tree may stand on another one by then. Without a branch the record stays as it is.
 */
export async function noteTip(
  $: EngineInterface,
  scope: Scope,
  { work, name }: { work: string; name: string },
): Promise<void> {
  const file = recordFile(workFolder(scope.place.roots, work), name)
  const record = await readJson($, file, asHelper)
  if (record.kind === 'unreadable') throw new Error(record.file.cause)
  const branch = record.kind === 'found' ? (record.value.branch ?? null) : null
  if (branch === null) return
  const tip = await commitOf($, scope.place.workspace, `refs/heads/${branch}`)
  if (tip === null) return
  failOn(await changeJson($, scope, file, asHelper, (old) => (old === null ? null : { tip })))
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
