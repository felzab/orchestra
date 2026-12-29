// The one way an agent's copy of the project goes.
import type { EngineInterface } from 'claude-code'
import { branchOf, copyOf } from '../core/agent-tree.ts'
import { takeInGroups } from '../core/groups.ts'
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
    const path = copyOf(root, agentId)
    const words = await removeCopy($, folder, path, agentId).catch((error: unknown) => copyTexts.stays(path, String(error)))
    if (words !== null) said.push(words)
  }
  const others = (await listCheckouts($, folder))
    .map(({ path }) => path)
    .filter((path) => path.startsWith(copyOf(root, '')) && !checks.some(({ agentId }) => path === copyOf(root, agentId)))
  return others.length === 0 ? said : [...said, copyTexts.others(others)]
}

/** Why something of it stays, or `null`. It is found by the agent's id, so no file names the folder that is deleted. */
async function removeCopy($: EngineInterface, folder: string, path: string, agentId: string): Promise<string | null> {
  const findListed = async (): Promise<Listed | undefined> => (await listCheckouts($, folder)).find((one) => one.path === path)
  let left: string | null = null
  if (await $.fs.exists(path)) {
    if ((await findListed())?.isLocked === true) return copyTexts.stays(path, copyTexts.locked)
    const links = (await $.session.info()).platform === 'windows' ? await linksIn($, path) : []
    if (links === null) return copyTexts.stays(path, copyTexts.unlisted)
    // Directly before the first thing goes: a message may have started the agent again while its folders were looked through.
    if (await runs($, agentId)) return copyTexts.stays(path, copyTexts.runs)
    // An error ends the removal here, since git must never meet a link that stayed.
    await takeInGroups(links, (link) => $.fs.remove(link))
    const removed = await git($, folder, ['-c', 'core.longpaths=true', 'worktree', 'remove', '--force', path], longest)
    if (removed.kind !== 'done') {
      if ((await findListed()) !== undefined) return copyTexts.stays(path, removed.words)
      // Where a program holds a file in it, git takes the copy off its list and stops half way.
      left = copyTexts.left(path, removed.words)
    }
  }
  const branch = branchOf(agentId)
  // Git keeps one that somebody has checked out elsewhere, which is theirs by now.
  if ((await commitAt($, folder, `refs/heads/${branch}`)) !== null) await git($, folder, ['branch', '-D', branch])
  return left
}

/**
 * Each link in a copy, or `null` where a folder of it cannot be looked through. On Windows `git worktree remove` empties what a
 * junction leads to, such as linked packages (docs/platform.md, D81). Installed packages hold thousands of folders, so many are
 * looked through at once.
 */
async function linksIn($: EngineInterface, copy: string): Promise<readonly string[] | null> {
  const links: string[] = []
  let folders: readonly string[] = [copy]
  while (folders.length > 0) {
    const listed = await takeInGroups(folders, async (folder) => {
      const entries = await $.fs.list(folder).catch(() => null)
      return entries === null ? null : entries.map(({ name, kind, isLink }) => ({ path: `${folder}/${name}`, kind, isLink }))
    })
    const entries = listed.flatMap((some) => some ?? [])
    if (listed.includes(null)) return null
    links.push(...entries.flatMap(({ path, isLink }) => (isLink ? [path] : [])))
    folders = entries.flatMap(({ path, kind, isLink }) => (kind === 'dir' && !isLink ? [path] : []))
  }
  return links
}

/** A checkout as Git lists it. */
interface Listed {
  readonly path: string
  /** Claude Code locks no copy of orchestra's making, so a lock on one is somebody's own. */
  readonly isLocked: boolean
}

async function listCheckouts($: EngineInterface, folder: string): Promise<readonly Listed[]> {
  const printed = (await ask($, folder, ['worktree', 'list', '--porcelain'])) ?? ''
  return printed.split('\n\n').flatMap((entry) => {
    const path = /^worktree (.+)$/m.exec(entry)?.[1]
    return path === undefined ? [] : [{ path, isLocked: /^locked/m.test(entry) }]
  })
}
