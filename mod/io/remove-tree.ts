// The one way an agent's copy of the project goes.
import type { EngineInterface } from 'claude-code'
import { branchOf, copyOf } from '../core/agent-tree.ts'
import type { Work } from '../core/work.ts'
import { copyTexts } from '../text/folder.ts'
import { runs } from './agents.ts'
import { ask, commitAt, git } from './git.ts'
import { mainCheckoutOf } from './scope.ts'

/** Ten minutes, the most Claude Code gives a call: a copy with its packages holds tens of thousands of files. */
const longest = { timeoutMs: 10 * 60 * 1000 }

/**
 * Removes the copy and the branch of each check of this work, with all that either holds: a check builds nothing. It gives a
 * sentence for each that stays, and for each copy of another agent that stands. What is gone already is no fault.
 */
export async function removeCopies($: EngineInterface, { folder, checks }: Work): Promise<readonly string[]> {
  const root = await mainCheckoutOf($, folder)
  const said: string[] = []
  for (const { agentId } of checks) {
    const words = await removeCopy($, folder, copyOf(root, agentId), agentId)
    if (words !== null) said.push(copyTexts.stays(copyOf(root, agentId), words))
  }
  const others = (await listCopies($, folder, root)).filter(
    (path) => !checks.some(({ agentId }) => path === copyOf(root, agentId)),
  )
  return others.length === 0 ? said : [...said, copyTexts.others(others)]
}

/** Why it stays, or `null`. It is found by the agent's id, so no file names the folder that is deleted. */
async function removeCopy($: EngineInterface, folder: string, path: string, agentId: string): Promise<string | null> {
  if (await $.fs.exists(path)) {
    if (await runs($, agentId)) return copyTexts.runs
    // `git worktree remove` empties what a junction of Windows leads to, such as linked packages (docs/platform.md, D81).
    const isCut = (await $.session.info()).platform !== 'windows' || (await cutLinks($, path))
    if (!isCut) return copyTexts.unlisted
    const removed = await git($, folder, ['-c', 'core.longpaths=true', 'worktree', 'remove', '--force', path], longest)
    if (removed.kind !== 'done') return removed.words
  }
  const branch = branchOf(agentId)
  if ((await commitAt($, folder, `refs/heads/${branch}`)) === null) return null
  const deleted = await git($, folder, ['branch', '-D', branch])
  return deleted.kind === 'done' ? null : deleted.words
}

/** Takes each link out of a folder and leaves what it leads to. It gives `false` where a folder cannot be looked through. */
async function cutLinks($: EngineInterface, folder: string): Promise<boolean> {
  const listed = await $.fs.list(folder).catch(() => null)
  if (listed === null) return false
  for (const { name, kind, isLink } of listed) {
    if (isLink) await $.fs.remove(`${folder}/${name}`)
    else if (kind === 'dir' && !(await cutLinks($, `${folder}/${name}`))) return false
  }
  return true
}

async function listCopies($: EngineInterface, folder: string, root: string): Promise<readonly string[]> {
  const printed = (await ask($, folder, ['worktree', 'list', '--porcelain'])) ?? ''
  return printed
    .split('\n')
    .flatMap((row) => (row.startsWith(`worktree ${copyOf(root, '')}`) ? [row.slice('worktree '.length)] : []))
}
