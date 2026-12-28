// The one way an agent's copy of the project goes, which no handler of an event takes.
import type { EngineInterface } from 'claude-code'
import { takeInGroups } from '../core/groups.ts'
import type { AgentTree, Scope } from '../core/types.ts'
import { treeReasons, treeTexts } from '../text/remove-tree.ts'
import { runs } from './agents.ts'
import { commitAt, git } from './git.ts'
import { mainCheckoutOf } from './own-places.ts'
import { reach } from './store.ts'
import { branchOf, listTrees } from './tree-record.ts'
import { spellPath } from './workspace.ts'

/** The most `$.process.run` takes, in milliseconds: a tree with its packages holds tens of thousands of files. */
const gitLimit = 600_000

/** Why the tree stays, in a sentence of the program's own. Any other error holds the words of git or of Claude Code. */
class Stays extends Error {}

/**
 * Removes the tree of an agent that only checked, and its branch, with all that either holds: it is told to build nothing,
 * so nothing there is work. Whether an agent is such a one is asked by whoever calls this. It gives a text on what stays,
 * or `null`. What is gone already is no fault, so that a call cut short is finished by the next. It throws nothing: each
 * error is a tree that stays.
 */
export async function removeTree($: EngineInterface, scope: Scope, tree: AgentTree): Promise<string | null> {
  try {
    const left = await takeAway($, scope, tree.agentId)
    return left.length === 0 ? null : left.join('\n')
  } catch (error) {
    const words = error instanceof Error ? error.message : String(error)
    return treeTexts.stays(tree.path, error instanceof Stays ? words : treeReasons.failed(words))
  }
}

/** Looks first and takes away then. It gives a text for each thing that stays although the tree is off git's list. */
async function takeAway($: EngineInterface, scope: Scope, agentId: string): Promise<readonly string[]> {
  // The removal runs from here and never from the tree: on Windows a program that stands in a folder keeps it there.
  const { workspace } = scope.place
  // By the agent's id and never by its record, which somebody may have changed to name the person's own checkout. Git's
  // list names a folder within `.git` for a project that is itself a submodule, so it does not give the main checkout.
  const path = `${await mainCheckoutOf($, workspace)}/.claude/worktrees/agent-${agentId}`
  const branch = branchOf(agentId)
  let entry: Listed | undefined
  for (const one of await listTrees($, workspace)) {
    if (one.path.endsWith(`/agent-${agentId}`) && (await spellPath($, one.path)) === path) entry = one
  }
  const lock = entry?.lock ?? null
  if (lock !== null && !isLeftBehind(lock, agentId)) throw new Stays(treeReasons.locked(lock))
  const links = entry !== undefined && (await $.fs.exists(path)) ? await linksIn($, path) : []

  // Directly before the first thing goes: a message may have started the agent again while its folders were looked through.
  if (await runs($, { agentId })) throw new Stays(treeReasons.runs)
  scope.signal.throwIfAborted()
  // An error ends the removal, since git must never meet a link that stayed.
  await takeInGroups(links, (link) => $.fs.remove(`${path}/${link}`))
  const words = entry === undefined ? null : await removeListed($, workspace, entry)
  const left = (await $.fs.exists(path)) ? [treeTexts.folderLeft(path, words)] : []
  if ((await commitAt($, workspace, `refs/heads/${branch}`)) === null) return left
  const refusal = await refusalOf($, workspace, ['branch', '-D', branch])
  return refusal === null ? left : [...left, treeTexts.branchLeft(branch, refusal)]
}

type Listed = Awaited<ReturnType<typeof listTrees>>[number]

/** Whether the lock is the one of Claude Code's own that a killed agent left: it names the agent. */
const isLeftBehind = (lock: string, agentId: string): boolean => `${lock} `.startsWith(`claude agent agent-${agentId} `)

/**
 * Each link in the tree, by its way from there, on Windows alone: there `git worktree remove` empties what a junction
 * leads to (docs/platform.md, D81), and a symbolic link it takes away itself on every system. The listing's `isLink`
 * tells one, and nothing behind it is looked at. It throws where a folder cannot be looked through.
 */
export async function linksIn($: EngineInterface, tree: string): Promise<readonly string[]> {
  if ((await $.session.info()).platform !== 'windows') return []
  const links: string[] = []
  // Installed packages hold thousands of folders, and one after another they keep the person waiting for a minute.
  let folders: readonly string[] = ['']
  while (folders.length > 0) {
    const deeper: string[] = []
    await takeInGroups(folders, async (below) => {
      const folder = `${tree}/${below}`.replace(/\/$/, '')
      const listed = await reach($, folder, $.fs.list(folder))
      // One that is not there may be there for git, as with a path Claude Code cannot follow.
      if (listed.kind !== 'found') {
        throw new Stays(treeReasons.unlisted(folder, listed.kind === 'missing' ? null : listed.file.reason))
      }
      for (const { name, kind, isLink } of listed.value) {
        if (isLink) links.push(`${below}${name}`)
        else if (kind === 'dir') deeper.push(`${below}${name}/`)
      }
    })
    folders = deeper
  }
  return links
}

/**
 * Has git remove the tree. Once git has begun it takes the tree off its list whatever fails then: that gives git's words,
 * and an error before it began is thrown.
 */
async function removeListed($: EngineInterface, workspace: string, { path, lock }: Listed): Promise<string | null> {
  const locked = lock === null ? null : await refusalOf($, workspace, ['worktree', 'unlock', path])
  // By force, since git keeps a tree with a changed or a new file otherwise, and each tree with submodules.
  const refusal = locked ?? (await refusalOf($, workspace, ['worktree', 'remove', '--force', path]))
  if (refusal !== null && (await listTrees($, workspace)).some((one) => one.path === path)) throw new Error(refusal)
  return refusal
}

/**
 * What git said where it refused, or `null` where it did as it was told. What works on the files of a whole tree takes
 * longer than the 30 seconds a call has by itself. On Windows, unless it is set so, git opens no path of more than 260 signs,
 * and a removal stops half way there.
 */
async function refusalOf($: EngineInterface, folder: string, args: readonly string[]): Promise<string | null> {
  const answer = await git($, folder, ['-c', 'core.longpaths=true', ...args], { timeoutMs: gitLimit })
  if (answer === 'missing') throw new Error('git could not be started')
  return answer.exitCode === 0 ? null : `${answer.stdout}\n${answer.stderr}`.trim()
}
