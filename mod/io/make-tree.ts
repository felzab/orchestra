// The copy of the project that an agent works in, a Git worktree under the main checkout. The program makes each one itself:
// Claude Code's own begins at the remote's state, and is not to be had after a `git init` in the same conversation
// (docs/platform.md, D24).
import type { EngineInterface } from 'claude-code'
import { branchOf, copyOf } from '../core/agent-tree.ts'
import { copyTexts } from '../text/folder.ts'
import { orFault } from './fault.ts'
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
    // An agent without these files can do most of its work.
    await orFault($, { event: 'vcs.isolate', agentId }, () => copyIncluded($, folder, path))
  }
  const commit = await commitAt($, path, 'HEAD')
  return commit === null ? { refusal: copyTexts.gone } : { path, branch, commit }
}

/**
 * Brings the copy of an agent that is asked again to the folder's last commit, by force: what lies in it is its own trial. One
 * that is gone, as behind the end of a work, is made anew: at the same path the agent works on in it (docs/platform.md, D77).
 */
export async function bringCopy($: EngineInterface, folder: string, agentId: string): Promise<Copy | NoCopy> {
  const path = copyOf(await mainCheckoutOf($, folder), agentId)
  if (!(await $.fs.exists(`${path}/.git`))) return makeCopy($, folder, agentId)
  const commit = await commitAt($, folder, 'HEAD')
  if (commit === null) return { refusal: copyTexts.gone }
  const moved = await git($, path, [...longPaths, 'switch', '--force', '--detach', commit], longest)
  return moved.kind === 'done' ? { path, branch: branchOf(agentId), commit } : { refusal: moved.words }
}

/**
 * Copies the ignored files that the project's `.worktreeinclude` names from the main checkout into a copy, as Claude Code does
 * for those of its own making alone (https://code.claude.com/docs/en/worktrees). One that fails keeps none behind it back.
 */
async function copyIncluded($: EngineInterface, folder: string, to: string): Promise<void> {
  const list = '.worktreeinclude'
  const main = await mainCheckoutOf($, folder)
  if (!(await $.fs.exists(`${main}/${list}`))) return
  const named = await git($, main, ['ls-files', '--others', '--ignored', `--exclude-from=${list}`, '-z'], longest)
  if (named.kind !== 'done') throw new Error(named.words)
  // A folder with a repository of its own, as another agent's copy, is listed by its name alone.
  const paths = named.printed.split('\0').filter((path) => path !== '' && !path.endsWith('/'))
  if (paths.length === 0) return
  // Claude Code copies none that git does not ignore. It ends with 1 where it ignores none of them.
  const ignored = await git($, main, ['check-ignore', '-z', '--stdin'], { stdin: `${paths.join('\0')}\0` })
  if (ignored.kind === 'refused' && ignored.code === 1) return
  if (ignored.kind !== 'done') throw new Error(ignored.words)
  const failed: unknown[] = []
  for (const path of ignored.printed.split('\0').filter((one) => one !== '')) {
    await copyFile($, `${main}/${path}`, `${to}/${path}`).catch((error: unknown) => failed.push(error))
  }
  if (failed.length > 0) throw failed[0]
}

/**
 * Copies a file into a folder that may not stand yet. Outside Windows `$.fs.copy` gives each copy the mode 600
 * (docs/platform.md, "Times and rights"), so a script could not be run there. `cp -p` keeps the mode, by POSIX.
 */
async function copyFile($: EngineInterface, from: string, to: string): Promise<void> {
  const { platform } = await $.session.info()
  if (platform === 'windows') return $.fs.copy(from, to)
  const command = 'mkdir -p "$(dirname "$2")" && cp -p "$1" "$2"'
  const { exitCode, stderr } = await $.process.run(['sh', '-c', command, 'sh', from, to], longest)
  if (exitCode !== 0) throw new Error(stderr.trim())
}
