// The branch sessions begin at, beside the remote's branch of the same name.
import type { EngineInterface } from 'claude-code'
import type { Session } from '../core/records.ts'
import type { Scope } from '../core/types.ts'
import type { Level, Pair, Raised } from '../text/base-level.ts'
import { mergeTexts } from '../text/merge.ts'
import { ask, git } from './git.ts'
import { bringIn } from './merge.ts'
import { answerOf, checkedOut, noteFetched, remotely } from './merged-branch.ts'
import { remoteName } from './remote.ts'
import { baseBelow, findBase } from './session-cut.ts'
import { commitOf } from './tree-record.ts'

/** The time a fetch has, in milliseconds. It is an estimate: a fetch carries files, which a question to the remote does not. */
const fetchLimit = 60_000

export type Fetched =
  | ({ readonly kind: 'fetched' } & Level)
  /** `words` is `null` where the remote did not answer in its time. The distance is that to what was fetched before. */
  | ({ readonly kind: 'failed'; readonly words: string | null } & Level)

interface Tracked extends Pair {
  /** The remote's branch as last fetched. */
  readonly ref: string
  /** Whether a session begins at the branch here too, and not at another remote's alone. */
  readonly isHere: boolean
}

/**
 * Fetches the base alone, and says how far the one here is from it. `null` where there is no remote or no base. `sessions`
 * are those of the work that goes on, whose branches are no base.
 */
export async function fetchBase(
  $: EngineInterface,
  scope: Scope,
  sessions: readonly Session[],
): Promise<Fetched | null> {
  const { workspace } = scope.place
  const tracked = await findTracked($, scope, sessions)
  if (tracked === null) return null
  const { name, remote, ref } = tracked
  // By default git takes along each submodule that changed (git-config, "fetch.recurseSubmodules").
  const args = ['-c', 'fetch.recurseSubmodules=false', 'fetch', '--no-tags', remote, `+refs/heads/${name}:${ref}`]
  const answer = await answerOf(git($, workspace, args, { ...remotely, timeoutMs: fetchLimit }))
  // A branch nobody has pushed yet lacks nothing. One that was there before was renamed or deleted, which is to be told.
  const isUnpushed =
    answer?.stderr.includes("couldn't find remote ref") === true && (await commitOf($, workspace, ref)) === null
  const level = await levelOf($, workspace, tracked)
  if (answer?.exitCode !== 0 && !isUnpushed) return { kind: 'failed', words: answer?.stderr.trim() ?? null, ...level }
  noteFetched(scope)
  return { kind: 'fetched', ...level }
}

/**
 * Brings the base up to the remote's as last fetched, by a fast-forward alone, whether or not it is checked out. `null`
 * where it lacks nothing.
 */
export async function raiseBase(
  $: EngineInterface,
  scope: Scope,
  sessions: readonly Session[],
): Promise<Raised | null> {
  const { workspace: folder } = scope.place
  const tracked = await findTracked($, scope, sessions)
  if (tracked === null) return null
  const level = await levelOf($, folder, tracked)
  if (level.behind === 0) return null
  if (level.own > 0) return { kind: 'apart', ...level }
  scope.signal.throwIfAborted()
  const { name, ref } = tracked
  if ((await checkedOut($, folder)) === name) {
    const [tip, commit] = (await ask($, folder, ['rev-parse', `refs/heads/${name}`, ref])).split('\n')
    const brought = await bringIn($, { folder, branch: name, tip: tip ?? '', commit: commit ?? '' })
    if (brought.kind === 'stops') return { kind: 'refused', reason: brought.text, isOnIt: true, ...level }
    return { kind: 'raised', said: brought.said, ...level }
  }
  // Without a "+" git moves the branch by a fast-forward alone (git-fetch, "<refspec>").
  const moved = await git($, folder, ['fetch', '--no-tags', '.', `${ref}:refs/heads/${name}`])
  if (moved !== 'missing' && moved.exitCode === 0) return { kind: 'raised', said: [], ...level }
  const words = moved === 'missing' ? mergeTexts.noGit : moved.stderr.trim()
  return { kind: 'refused', reason: mergeTexts.refused(words), isOnIt: false, ...level }
}

async function findTracked(
  $: EngineInterface,
  scope: Scope,
  sessions: readonly Session[],
): Promise<Tracked | null> {
  const { workspace } = scope.place
  const base = await findBase($, scope, null, baseBelow(sessions, await checkedOut($, workspace)))
  if (base === null) return null
  // In a fork the base can be a branch of the project it comes from.
  const other = /^refs\/remotes\/(?!origin\/)([^/]+)\//.exec(base.ref)?.[1]
  const remote = other ?? (await remoteName($, workspace))
  if (remote === null) return null
  const { name } = base
  return { name, remote, ref: `refs/remotes/${remote}/${name}`, isHere: other === undefined }
}

async function levelOf($: EngineInterface, folder: string, { name, remote, ref, isHere }: Tracked): Promise<Level> {
  const here = `refs/heads/${name}`
  const isPair = isHere && (await commitOf($, folder, here)) !== null && (await commitOf($, folder, ref)) !== null
  const count = async (range: string): Promise<number> =>
    isPair ? (await ask($, folder, ['rev-list', range])).split('\n').length - 1 : 0
  return { name, remote, behind: await count(`${here}..${ref}`), own: await count(`${ref}..${here}`) }
}
