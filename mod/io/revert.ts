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
 * Reverts the landing of this commit, or the undo of one. The commit is made in a worktree of its own, so that no revert, no
 * hook and no clearing up runs beside the person's changes, and the checkout only follows to it.
 */
export async function revert(
  $: EngineInterface,
  { place }: Scope,
  { work, session, branch }: Pick<Unbarred, 'work' | 'session' | 'branch'>,
  landing: string,
): Promise<Reverted> {
  const folder = place.workspace
  const tree = undoFolder(sessionCacheFolder(place.roots, work, session))
  const tip = await headOf($, folder)
  let made: Reverted
  // One that a kill left.
  await takeAway($, folder, tree)
  try {
    made = await makeUndo($, { folder, tree, tip }, landing)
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
  landing: string,
): Promise<Reverted> {
  const parents = await git($, folder, ['log', '-1', '--format=%P', landing])
  if (parents === 'missing' || parents.exitCode !== 0) return stops(mergeTexts.refused(wordsOf(parents)))
  const added = await git($, folder, [...long, 'worktree', 'add', '--detach', tree, tip], { timeoutMs: longest })
  if (added === 'missing' || added.exitCode !== 0) return stops(mergeTexts.refused(wordsOf(added)))

  const isMerge = parents.stdout.trim().includes(' ')
  // With the person's `revert.reference` git would shorten the name by which `undoOf` finds the commit.
  const options = [...long, '-c', 'revert.reference=false']
  const answer = await gitWithHooks($, tree, [
    ...options,
    'revert',
    '--no-edit',
    ...(isMerge ? ['-m', '1'] : []),
    landing,
  ]).catch((error: unknown) => {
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
  return isEmpty ? stops(revertTexts.notHeld, why) : stops(why, revertTexts.unchanged)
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

/**
 * The commit that took this one back, a landing or the undo of one, on the branch that ends at `upTo`, or `null`
 * where none did. Git alone is asked, since the log and the plan's item can lack an undo that a kill cut short: it writes
 * the line "This reverts commit" into each undo, also into one whose subject reads "Reapply", as an undo of an undo's does
 * (https://git-scm.com/docs/git-revert). An undo that was itself taken back counts no more, however often that goes on.
 */
export async function undoOf(
  $: EngineInterface,
  folder: string,
  commit: string,
  upTo = 'HEAD',
): Promise<string | null> {
  const answer = await git($, folder, ['log', '-z', '--format=%H%n%B', `${commit}..${upTo}`])
  if (answer === 'missing') throw new Error('git could not be started')
  if (answer.exitCode !== 0) throw new Error(`git log ended with ${String(answer.exitCode)}: ${answer.stderr.trim()}`)
  const undos = answer.stdout.split('\0').map((text) => ({
    commit: text.slice(0, text.indexOf('\n')),
    // `revert.reference` in the person's configuration makes git shorten the name there.
    takesBack: [...text.matchAll(/^This reverts commit ([0-9a-f]{4,64})\b/gm)].map(([, name = '']) => name),
  }))
  const standing = (one: string): string | null =>
    undos.find((undo) => undo.takesBack.some((name) => isSame(name, one)) && standing(undo.commit) === null)?.commit ??
    null
  return standing(commit)
}

/** Whether this commit has been taken back and still is, as `undoOf` finds it. */
export async function isUndone($: EngineInterface, folder: string, commit: string): Promise<boolean> {
  return (await undoOf($, folder, commit)) !== null
}

/** Whether two names of a commit, of which either may be shortened, are of the same one. */
const isSame = (one: string, other: string): boolean => one.startsWith(other) || other.startsWith(one)
