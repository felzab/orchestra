// The commit that takes a landing back, and whether one was taken back.
import type { EngineInterface } from 'claude-code'
import { sessionCacheFolder, undoFolder } from '../core/paths.ts'
import type { Phase, Scope } from '../core/types.ts'
import { mergeTexts } from '../text/merge.ts'
import { revertTexts } from '../text/revert.ts'
import { git, type GitResult } from './git.ts'
import { gitWithHooks, isLate } from './hooks.ts'
import type { Unbarred } from './landing-bars.ts'
import { bringIn, pathsWith, statusOf } from './merge.ts'
import { removeFolder } from './remove-folder.ts'

type Made = Phase<{ readonly commit: string }>
/** What a revert came to. At a conflict nothing is changed either, and `paths` are the files in which it met a later change. */
export type Reverted = Made | { readonly kind: 'conflict'; readonly paths: readonly string[] }

/** The most `$.process.run` takes, in milliseconds: a checkout can hold tens of thousands of files. */
const longest = 600_000

const stops = (...texts: readonly string[]): Phase<never> => ({ kind: 'stops', text: texts.join('\n\n') })

/**
 * Reverts the landing of this commit, or the undo of one, or the commits of one change, given the newest first, in one
 * commit. That is made in a worktree of its own, so that no revert, no hook and no clearing up runs beside the person's
 * changes, and the checkout only follows to it.
 */
export async function revert(
  $: EngineInterface,
  { place }: Scope,
  { work, session, branch }: Pick<Unbarred, 'work' | 'session' | 'branch'>,
  landings: readonly [string, ...string[]],
): Promise<Reverted> {
  const folder = place.workspace
  const tree = undoFolder(sessionCacheFolder(place.roots, work, session), landings[0])
  const tip = await headOf($, folder)
  let made: Reverted
  // One that a kill left.
  await takeAway($, folder, tree)
  try {
    made = await makeUndo($, { folder, tree, tip }, landings)
  } finally {
    await takeAway($, folder, tree)
  }
  if (made.kind !== 'goes') return made
  const brought = await bringIn($, { folder, branch, tip, commit: made.commit })
  return brought.kind === 'stops' ? brought : { ...brought, commit: made.commit }
}

/** Makes the commit in the new worktree `tree`, on `tip` with no branch checked out. */
async function makeUndo(
  $: EngineInterface,
  { folder, tree, tip }: Readonly<Record<'folder' | 'tree' | 'tip', string>>,
  landings: readonly [string, ...string[]],
): Promise<Reverted> {
  const [landing, ...others] = landings
  // Of a change of several commits none is a merge, and the first of them says best what it was.
  const oldest = others.at(-1) ?? landing
  const shown = await git($, folder, ['log', '-1', '--format=%P%n%s', oldest])
  if (shown === 'missing' || shown.exitCode !== 0) return stops(mergeTexts.refused(wordsOf(shown)))
  const [parents = '', subject = ''] = shown.stdout.split('\n')
  const added = await git($, folder, [...long, 'worktree', 'add', '--detach', tree, tip], { timeoutMs: longest })
  if (added === 'missing' || added.exitCode !== 0) return stops(mergeTexts.refused(wordsOf(added)))

  const isMerge = parents.includes(' ')
  // With the person's `revert.reference` git would shorten the name by which `undoOf` finds the commit.
  const options = [...long, '-c', 'revert.reference=false']
  const kept =
    others.length === 0
      ? null
      : await git($, tree, [...long, 'revert', '--no-commit', ...landings], { timeoutMs: longest })
  const isStopped = kept === 'missing' || (kept !== null && kept.exitCode !== 0)
  // Git writes the line by which `undoOf` finds a commit for one of several alone. And a revert's own commit asks neither
  // the hook `pre-commit` nor `commit-msg`, so the commit of several leaves them out too.
  const last =
    kept === null
      ? [...options, 'revert', '--no-edit', ...(isMerge ? ['-m', '1'] : []), landing]
      : [...long, 'commit', '--no-verify', '-m', revertTexts.message(subject, landings)]
  const answer = isStopped
    ? kept
    : await gitWithHooks($, tree, last).catch((error: unknown) => {
        if (isLate(error)) return 'late' as const
        throw error
      })
  // One that was cut off behind its commit, as in the hook `post-commit`, is made.
  const commit = await headOf($, tree)
  if (commit !== tip) return { kind: 'goes', said: [], commit }
  const status = await statusOf($, tree)
  const conflicts = pathsWith(/U|AA|DD/, status)
  if (conflicts.length > 0) return { kind: 'conflict', paths: conflicts }
  if (answer === 'late') return stops(mergeTexts.late, revertTexts.unchanged)
  const why = mergeTexts.refused(wordsOf(answer))
  // After a hook or a signing that refused, all of it stands staged, and git 2.56 ends with 1 there too. Any other failure
  // leaves nothing staged either, but has another code.
  const isEmpty = answer !== 'missing' && answer.exitCode === 1 && status.length === 0
  // Git's own words there tell of the worktree, which the person never sees.
  return isEmpty ? stops(revertTexts.notHeld) : stops(why, revertTexts.unchanged)
}

/** For the worktree, whose folder lies deeper than the project's: Windows ends a path at 260 signs otherwise. */
const long = ['-c', 'core.longpaths=true']

/** Takes the worktree away, also a half made one. Where that fails git names its folder as the next undo makes its own. */
async function takeAway($: EngineInterface, folder: string, tree: string): Promise<void> {
  // The second `--force` is for the lock that git puts on one while it makes it.
  const args = [...long, 'worktree', 'remove', '--force', '--force', tree]
  await git($, folder, args, { timeoutMs: longest }).catch(() => undefined)
  await removeFolder($, tree).catch(() => undefined)
}

async function headOf($: EngineInterface, folder: string): Promise<string> {
  const answer = await git($, folder, ['rev-parse', 'HEAD'])
  if (answer === 'missing' || answer.exitCode !== 0) throw new Error(`git rev-parse: ${wordsOf(answer)}`)
  return answer.stdout.trim()
}

const wordsOf = (answer: GitResult | 'missing'): string =>
  answer === 'missing' ? mergeTexts.noGit : `${answer.stdout}\n${answer.stderr}`.trim()

/** A commit that takes others back, each by the name its message gives it, which may be a shortened one. */
interface Undo {
  readonly commit: string
  readonly takesBack: readonly string[]
}

/**
 * Each undo behind this commit, on the branch that ends at `upTo`: that of a later commit is among them too. Git alone is
 * asked, since the log and the plan's item can lack an undo that a kill cut short: it writes the line "This reverts commit"
 * into each undo, also into one whose subject reads "Reapply", as an undo of an undo's does
 * (https://git-scm.com/docs/git-revert).
 */
export async function undosBehind(
  $: EngineInterface,
  folder: string,
  commit: string,
  upTo = 'HEAD',
): Promise<readonly Undo[]> {
  // The other messages can be more than a call gives back.
  const only = '--grep=This reverts commit'
  const answer = await git($, folder, ['log', '-z', only, '--format=%H%n%B', `${commit}..${upTo}`])
  if (answer === 'missing') throw new Error('git could not be started')
  if (answer.exitCode !== 0) throw new Error(`git log ended with ${String(answer.exitCode)}: ${answer.stderr.trim()}`)
  return answer.stdout.split('\0').map((text) => ({
    commit: text.slice(0, text.indexOf('\n')),
    // `revert.reference` in the person's configuration makes git shorten the name there.
    takesBack: [...text.matchAll(/^This reverts commit ([0-9a-f]{4,64})\b/gm)].map(([, name = '']) => name),
  }))
}

/**
 * The one of these undos that took this commit back, a landing or an undo itself, or `null` where none did. One that was
 * taken back in its turn counts no more, however often that goes on.
 */
export function standingUndo(undos: readonly Undo[], commit: string): string | null {
  const standing = undos.find(
    (undo) => undo.takesBack.some((name) => isSame(name, commit)) && standingUndo(undos, undo.commit) === null,
  )
  return standing?.commit ?? null
}

/** Those of these undos, the newest first, that took back one of these commits, or an undo of one. */
export function undosOf(undos: readonly Undo[], commits: readonly string[]): ReadonlySet<string> {
  const found = new Set<string>()
  for (const { commit, takesBack } of undos.toReversed()) {
    const known = [...commits, ...found]
    if (takesBack.some((name) => known.some((one) => isSame(name, one)))) found.add(commit)
  }
  return found
}

/** The commit that took this one back and stands, on the branch that ends at `upTo`, or `null`. */
export async function undoOf(
  $: EngineInterface,
  folder: string,
  commit: string,
  upTo = 'HEAD',
): Promise<string | null> {
  return standingUndo(await undosBehind($, folder, commit, upTo), commit)
}

/** Whether two names of a commit, of which either may be shortened, are of the same one. */
const isSame = (one: string, other: string): boolean => one.startsWith(other) || other.startsWith(one)
