// The work of agents that is neither landed nor discarded.
import type { EngineInterface, ProcessRunInit } from 'claude-code'
import { isUnderWay } from '../core/forecast.ts'
import { readFacts } from '../core/order.ts'
import { agentsFolder, briefFile, logFolder, workFile, workFolder } from '../core/paths.ts'
import { asHelper, asLogLine, asWork, type Helper, isOfKind } from '../core/records.ts'
import type { AgentTree, Scope } from '../core/types.ts'
import { runs } from './agents.ts'
import { git } from './git.ts'
import { isHolder, readHeld } from './holder.ts'
import { checkedOut } from './merged-branch.ts'
import { readEntries, readJson, readLines, readText } from './store.ts'
import { changedBeyondSetUp } from './tree-setup.ts'
import { spellPath } from './workspace.ts'

/** What one agent left that is in no landing. */
export interface Unlanded {
  readonly agent: string
  /** Whether it is still at work. */
  readonly isRunning: boolean
  /** `null` where that one is gone. */
  readonly tree: string | null
  readonly branch: string | null
  /** The last commit that is neither landed nor discarded, `null` where the tree holds changes alone. */
  readonly commit: string | null
  /** When that commit was made, or the agent's last event where there is none. */
  readonly at: string | null
  /** Whether its tree holds changes in no commit. */
  readonly isUncommitted: boolean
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

/**
 * Each of them in every session of the work, by the agents' records and never by a branch's or a folder's name. Git is
 * asked in the work's own folder. It throws where git cannot say, or the records cannot be listed, so that nobody takes
 * that for "nothing is left". An agent whose own record cannot be read is not in the list, so whoever asks about one agent
 * reads that record first.
 */
export async function unlandedWork($: EngineInterface, scope: Scope, work: string): Promise<readonly Unlanded[]> {
  const folder = workFolder(scope.place.roots, work)
  const record = await readJson($, workFile(folder), asWork)
  if (record.kind === 'unreadable') throw new Error(record.file.cause)
  if (record.kind === 'missing') return []
  const { workspace, sessions } = record.value
  const { items, unreadable } = await readEntries($, agentsFolder(folder), asHelper)
  const shut = unreadable.find(({ path }) => path === agentsFolder(folder))
  if (shut !== undefined) throw new Error(shut.cause)
  const agents = items
    .map(({ value }) => value)
    .filter(({ tree, branch }) => tree !== undefined || branch !== undefined)
  if (agents.length === 0) return []
  const trees = await listTrees($, workspace)
  if (trees.length === 0) return []

  const branches = await askGit($, workspace, ['for-each-ref', '--format=%(refname)', 'refs/heads'])
  const [current, held] = await Promise.all([checkedOut($, workspace), readHeld($, scope)])
  // The list of this process does not name the agents of another conversation.
  const isElsewhere = held.kind === 'found' && held.value.work === work && !isHolder(scope, held.value)
  const landedOn = (session: string): readonly (string | null)[] => {
    const isThere = sessions.some(({ name, branch }) => name === session && branches.includes(refOf(branch)))
    // A later session lands what the successor of an earlier one's agent brought in.
    return [...sessions.map(({ branch }) => branch), ...(isThere ? [] : [current])]
  }
  const recorded = [...agents.map(({ branch }) => branch), ...sessions.flatMap(({ base, branch }) => [base, branch])]
  let discarded: ReturnType<typeof readDiscarded> | null = null
  /** Whether one of these branches holds the commit, or somebody decided against it, or against `own`, which ends there. */
  const isSettled = async (
    commit: string,
    on: readonly (string | null | undefined)[],
    own: string | null = null,
  ): Promise<boolean> => {
    const holders = await askGit($, workspace, [
      'for-each-ref',
      '--format=%(refname)',
      '--contains',
      commit,
      'refs/heads',
    ])
    if (on.some((branch) => holders.includes(refOf(branch)))) return true
    // A successor's branch may end where the discarded one does, and nobody decided against that one.
    return (await (discarded ??= readDiscarded($, folder))).some(
      ({ branch, tip }) => tip === commit && (own === null || branch === own),
    )
  }
  /** A tree that git cannot read counts as holding changes, so that it is named and hides no other. */
  const isChanged = async (tree: AgentTree): Promise<boolean> => {
    try {
      return (await changedBeyondSetUp($, scope, tree)).length > 0
    } catch (error) {
      if (scope.signal.aborted) throw error
      return true
    }
  }

  const lookAt = async (agent: Helper): Promise<Unlanded | null> => {
    const tree = await findTree($, trees, agent)
    const branch = branches.includes(refOf(agent.branch)) ? (agent.branch ?? null) : null
    if (tree === null && branch === null) return null
    const landings = landedOn(agent.session).filter((one) => one !== branch)
    let commit: string | null = null
    if (branch !== null) {
      const [tip = ''] = await askGit($, workspace, ['rev-parse', '--verify', refOf(branch)])
      if (!(await isSettled(tip, landings, branch))) commit = tip
    }
    // On no branch, or on another than its record names, it may hold commits that no record leads to. The one its order had
    // it read is not its own.
    if (
      tree !== null &&
      tree.branch !== agent.branch &&
      tree.head !== (await commitToRead($, folder, agent.name)) &&
      !(await isSettled(tree.head, [...landings, ...recorded]))
    ) {
      commit = tree.head
    }
    const isUncommitted = tree !== null && (await isChanged({ ...tree, branch: agent.branch ?? '', commit: null }))
    if (commit === null && !isUncommitted) return null
    const [made] = commit === null ? [] : await askGit($, workspace, ['log', '-1', '--format=%cI', commit])
    return {
      agent: agent.name,
      isRunning: isElsewhere ? isUnderWay(agent) : await runs($, agent),
      tree: tree?.path ?? null,
      branch,
      commit,
      at: made ?? agent.lastEventAt ?? agent.dispatchedAt ?? null,
      isUncommitted,
    }
  }
  return (await Promise.all(agents.map(lookAt))).filter((one) => one !== null)
}

/** The commit that the order of the agent of this name in the work's folder has it read, or `null` where none can be read. */
export async function commitToRead($: EngineInterface, folder: string, name: string): Promise<string | null> {
  const order = await readText($, briefFile(folder, name))
  return order.kind === 'found' ? (readFacts(order.value, name)?.commit ?? null) : null
}

const refOf = (branch: string | null | undefined): string => `refs/heads/${branch ?? ''}`

/**
 * The agent's tree, or `null` where git lists none of its id under `.claude/worktrees/`, and where the folder holds no
 * `.git` of its own. The folder is the one git names: that of the record is out of date once the project was moved.
 */
async function findTree($: EngineInterface, trees: readonly Listed[], { agentId }: Helper) {
  const listed = trees.find(({ path }) => path.endsWith(`/.claude/worktrees/agent-${agentId ?? ''}`))
  if (typeof agentId !== 'string' || listed === undefined) return null
  const path = await spellPath($, listed.path)
  return (await $.fs.exists(`${path}/.git`)) ? { ...listed, agentId, path } : null
}

/** Each checkout of the repository this folder is the top of, the main one first, and none where it has no `.git`. */
export async function listTrees($: EngineInterface, folder: string): Promise<readonly Listed[]> {
  if (!(await $.fs.exists(`${folder}/.git`))) return []
  const listed: Listed[] = []
  for (const line of await askGit($, folder, ['worktree', 'list', '--porcelain'])) {
    const [, word = '', value = ''] = /^(\S+)(?: (.*))?$/.exec(line) ?? []
    const last = listed.at(-1)
    if (word === 'worktree') listed.push({ path: value, head: '', branch: null, lock: null })
    else if (word === 'HEAD' && last) listed.splice(-1, 1, { ...last, head: value })
    else if (word === 'branch' && last) listed.splice(-1, 1, { ...last, branch: value.replace(/^refs\/heads\//, '') })
    else if (word === 'locked' && last) listed.splice(-1, 1, { ...last, lock: value })
  }
  return listed
}

/** Each branch that was discarded, with its last commit then. */
async function readDiscarded($: EngineInterface, folder: string) {
  const { items } = await readLines($, logFolder(folder), asLogLine)
  return items.flatMap((line) => (isOfKind(line, 'discarded') ? line.branches : []))
}

/** The lines git printed. Where it refuses, its words are thrown. */
export async function askGit(
  $: EngineInterface,
  folder: string,
  args: readonly string[],
  init: Omit<ProcessRunInit, 'cwd'> = {},
): Promise<readonly string[]> {
  const answer = await git($, folder, args, init)
  if (answer === 'missing') throw new Error(answer)
  if (answer.exitCode !== 0) throw new Error(answer.stderr.trim())
  return answer.stdout.split('\n').filter((line) => line !== '')
}
