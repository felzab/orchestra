// What an agent's branch would bring in of an earlier session's work, which `land` never does by itself.
import type { EngineInterface } from 'claude-code'
import { logFolder, workFile } from '../core/paths.ts'
import { asHelper, asLogLine, asWork, type Helper, isOfKind } from '../core/records.ts'
import type { Scope } from '../core/types.ts'
import { recordFile } from './agents.ts'
import { forerunnersOf } from './claims.ts'
import { ask, commitAt, git, isIn } from './git.ts'
import type { Unbarred } from './landing-bars.ts'
import { readJson, readLines } from './store.ts'

/** The earlier work, by a name git knows it by. */
interface EarlierWork {
  readonly name: string
  /** Whether the open session's branch holds it all the same, by other commits, as behind a squashed merge. */
  readonly isHeld: boolean
}

/** The commit the agent's tree began at, by the record's last entry of a tree, or `null` where it holds none. */
export function beganAt({ created = [] }: Helper): string | null {
  const commits = created.flatMap((made) =>
    typeof made === 'object' && made !== null && 'kind' in made && made.kind === 'tree' ? [made.commit] : [],
  )
  const last = commits.at(-1)
  return typeof last === 'string' ? last : null
}

/**
 * The work of an earlier session that the agent's branch holds and the open session's does not, or `null` where the
 * landing brings the agent's own work alone. A work whose content is there already counts only where git would merge the
 * agent's branch in another way than from the commit at which the agent left that work: it knows of no squash, and would
 * leave out what the agent took out of that work.
 */
export async function findEarlierWork(
  $: EngineInterface,
  scope: Scope,
  { work, folder, branch: sessionBranch }: Unbarred,
  {
    agent,
    sessionTip,
    tip,
    ownCommits,
    merges,
  }: {
    readonly agent: Helper
    readonly sessionTip: string
    readonly tip: string
    /** What the agent's branch holds and the session's does not. */
    readonly ownCommits: readonly string[]
    /** The merges among them and among those of `land`'s, the newest first, each with the commit it brought in. */
    readonly merges: readonly { readonly commit: string; readonly brought: string }[]
  },
): Promise<EarlierWork | null> {
  const { workspace } = scope.place
  /** Each such work by the name it is told by, its end, and the last commit of it that the agent's branch holds. */
  const found: { name: string; end: string; left: string }[] = []
  const sessions = await readJson($, workFile(folder), asWork)
  for (const { branch } of sessions.kind === 'found' ? sessions.value.sessions.toReversed() : []) {
    if (branch === null || branch === sessionBranch) continue
    const end = await commitAt($, workspace, `refs/heads/${branch}`)
    if (end === null) continue
    found.push({ name: branch, end, left: (await ask($, workspace, ['merge-base', end, tip])).trim() })
  }
  // Orchestra deletes a branch that GitHub has merged, and the session's need not hold that merge before the next pull.
  const { items: lines } = await readLines($, logFolder(folder), asLogLine)
  const newest = lines
    .map((line) => (isOfKind(line, 'landed') ? line.commit : isOfKind(line, 'undone') ? line.revert : ''))
    .findLast((commit) => ownCommits.includes(commit))
  const records = [agent]
  for (const name of await forerunnersOf($, scope, work, agent.name)) {
    const record = await readJson($, recordFile(folder, name), asHelper)
    if (record.kind === 'found') records.push(record.value)
  }
  // The agent's branch may hold a later state of it than the one it began on. `land` merges one in, for this agent or one
  // before it. Of one that an agent merged by hand the log knows the newest landing, or the newest undo, and what stands
  // behind that is not seen: a branch of the person's that was merged by hand would else count as such a work.
  const byLand = new Set(records.flatMap(({ landCommits = [] }) => landCommits))
  const taken = merges.filter(({ commit }) => byLand.has(commit)).map(({ brought }) => brought)
  found.push(...[...taken, ...(newest === undefined ? [] : [newest])].map((name) => ({ name, end: name, left: name })))
  for (const began of records.map(beganAt)) {
    // The agent may not have taken up what the one before it began on.
    if (began === null || !(await isIn($, workspace, began, tip, 'no'))) continue
    found.push({ name: began, end: began, left: began })
  }

  const settled = [sessionTip]
  for (const { name, end, left } of found) {
    let isSettled = false
    for (const commit of settled) isSettled ||= await isIn($, workspace, left, commit)
    if (isSettled) continue
    const held = await findHeld($, workspace, sessionTip, [end, left])
    if (held === null) return { name, isHeld: false }
    const asGit = await mergedTree($, workspace, [sessionTip, tip])
    const asMeant = await mergedTree($, workspace, [`--merge-base=${left}`, sessionTip, tip])
    // A git before 2.40 does not know the option, and there the work counts, which costs one more merge and no more.
    if (asGit === null || asGit !== asMeant) return { name: held === end ? name : held, isHeld: true }
    // What lies before it came in with it, though the content may have changed since.
    settled.push(left)
  }
  return null
}

/** The first of these commits whose content the session's last commit holds, or `null`, also where git cannot say. */
async function findHeld(
  $: EngineInterface,
  workspace: string,
  sessionTip: string,
  commits: readonly string[],
): Promise<string | null> {
  const own = (await ask($, workspace, ['log', '-1', '--format=%T', sessionTip])).trim()
  for (const commit of new Set(commits)) {
    if ((await mergedTree($, workspace, [sessionTip, commit])) === own) return commit
  }
  return null
}

/** The tree git would make of this merge, or `null` at a conflict and from a git before 2.38, which cannot say it. */
async function mergedTree($: EngineInterface, workspace: string, args: readonly string[]): Promise<string | null> {
  const merged = await git($, workspace, ['merge-tree', '--write-tree', ...args])
  return merged !== 'missing' && merged.exitCode === 0 ? merged.stdout.trim() : null
}
