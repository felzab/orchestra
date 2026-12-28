// Brings an agent's work from its tree onto the session's branch, as one commit that `undo` takes back.
import type { EngineInterface } from 'claude-code'
import { isDeclared } from '../core/declared.ts'
import { type Helper, type PlannedItem } from '../core/records.ts'
import { changedPaths } from '../io/changed-count.ts'
import { ask, commitAt } from '../io/git.ts'

// Keeping the agent from starting while its work lands

/**
 * The agent's own commits, whether one of them is a merge, all merges with theirs, the newest first, and each path its branch would bring, by what differs in the
 * end: a change that was taken back is none, and neither is a file that both branches hold alike, as behind a squashed
 * merge. A path that the steps of an earlier call changed alone stands in `stepPaths` and not in `paths`.
 */
async function readBranch(
  $: EngineInterface,
  folder: string,
  { sessionTip, tip, landCommits }: { sessionTip: string; tip: string; landCommits: readonly string[] },
) {
  const listed = await ask($, folder, ['log', '--format=%H %P', `${sessionTip}..${tip}`], 'throws')
  const commits = listed
    .split('\n')
    .filter((line) => line !== '')
    .map((line) => line.split(' '))
  const isOwn = ([id = '']: readonly string[]): boolean => !landCommits.includes(id)
  const changedIn = async (some: readonly (readonly string[])[]): Promise<readonly string[]> => {
    const each = await Promise.all(some.map(([id = '', parent = '']) => changedPaths($, folder, parent, id)))
    return [...new Set(each.flat())]
  }
  const own = commits.filter(isOwn)
  const shared = (await ask($, folder, ['merge-base', sessionTip, tip])).trim()
  const all = await changedPaths($, folder, shared, tip)
  const unlike = new Set(shared === sessionTip ? all : await changedPaths($, folder, sessionTip, tip))
  // A merge of `land`'s has two parents, and a commit of the steps has one.
  const stepPaths = await changedIn(commits.filter((commit) => !isOwn(commit) && commit.length === 2))
  const ownPaths = stepPaths.length === 0 ? all : await changedIn(own)
  return {
    ownCommits: own.map(([id = '']) => id),
    hasMerged: own.some(({ length }) => length > 2),
    merges: commits.flatMap(([commit = '', , brought]) => (brought === undefined ? [] : [{ commit, brought }])),
    paths: all.filter((path) => unlike.has(path) && (!stepPaths.includes(path) || ownPaths.includes(path))),
    stepPaths,
    shared,
  }
}

/** The files this agent's branch would bring that the plan does not name for its item, as `judge` tells them before a merge. */
export async function findUndeclared(
  $: EngineInterface,
  workspace: string,
  sessionBranch: string,
  { branch = null, landCommits = [] }: Helper,
  item: PlannedItem,
): Promise<readonly string[]> {
  const [sessionTip, tip] = await Promise.all([sessionBranch, branch ?? ''].map((name) => commitAt($, workspace, `refs/heads/${name}`)))
  if (sessionTip == null || tip == null) return []
  const { paths } = await readBranch($, workspace, { sessionTip, tip, landCommits })
  return paths.filter((path) => !isDeclared(item, path))
}
