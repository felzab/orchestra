// The copy of the project that an agent works in, a Git worktree under the main checkout. The program makes each one itself:
// Claude Code's own begins at the remote's state, and is not to be had after a `git init` in the same conversation
// (docs/platform.md, D24).
import type { EngineInterface } from 'claude-code'
import { branchOf, copyOf } from '../core/agent-tree.ts'
import { copyTexts } from '../text/folder.ts'
import { commitAt, git } from './git.ts'
import { mainCheckoutOf } from './scope.ts'

export interface Copy {
  readonly path: string
  readonly branch: string
  /** The commit it stands on. */
  readonly commit: string
}

/** Why there is no copy, or none at the right commit, for whoever sends the agent. */
export interface NoCopy {
  readonly refusal: string
}

/** Ten minutes, the most Claude Code gives a call. */
const longest = { timeoutMs: 10 * 60 * 1000 }
/** On Windows, unless it is set so, git writes no path of more than 260 signs, and the copy lies deeper than the project. */
const longPaths = ['-c', 'core.longpaths=true']

/** Makes the copy of a new agent at the folder's last commit, or gives the one that stands there already, as it is. */
export async function makeCopy($: EngineInterface, folder: string, agentId: string): Promise<Copy | NoCopy> {
  const path = copyOf(await mainCheckoutOf($, folder), agentId)
  const branch = branchOf(agentId)
  if (!(await $.fs.exists(`${path}/.git`))) {
    // A project of many files git writes with one worker for each core.
    const args = [...longPaths, '-c', 'checkout.workers=0', 'worktree', 'add', '-b', branch, path, 'HEAD']
    const made = await git($, folder, args, longest)
    if (made.kind !== 'done') return { refusal: made.words }
  }
  const commit = await commitAt($, path, 'HEAD')
  return commit === null ? { refusal: copyTexts.gone } : { path, branch, commit }
}

/** Brings the copy of an agent that is asked again to the folder's last commit, by force: what lies in it is its own trial. */
export async function bringCopy($: EngineInterface, folder: string, agentId: string): Promise<Copy | NoCopy> {
  const path = copyOf(await mainCheckoutOf($, folder), agentId)
  const commit = await commitAt($, folder, 'HEAD')
  if (commit === null || !(await $.fs.exists(`${path}/.git`))) return { refusal: copyTexts.gone }
  const moved = await git($, path, [...longPaths, 'switch', '--force', '--detach', commit], longest)
  return moved.kind === 'done' ? { path, branch: branchOf(agentId), commit } : { refusal: moved.words }
}
