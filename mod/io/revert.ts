// The commit that takes a landing back, and whether one was taken back.
import type { EngineInterface } from 'claude-code'
import type { Phase, Scope } from '../core/types.ts'
import { revertTexts } from '../text/revert.ts'
import { git, type GitResult } from './git.ts'
import { heldFileIn } from './held-file.ts'
import { gitWithHooks } from './hooks.ts'

/** What a revert came to. At a conflict nothing is changed either, and `paths` are the files in which it met a later change. */
export type Reverted =
  Phase<{ readonly commit: string }> | { readonly kind: 'conflict'; readonly paths: readonly string[] }

const stops = (texts: readonly string[]): Phase<never> => ({ kind: 'stops', text: texts.join('\n\n') })

/**
 * Reverts the landing of this commit, or the undo of one, or leaves every file as it was and says what stood in the way.
 * `git revert --abort` finds nothing where a hook, a signing or a file that another program holds stopped git half way, so
 * there each path is put back from `HEAD`.
 */
export async function revert($: EngineInterface, { place }: Scope, landing: string): Promise<Reverted> {
  const folder = place.workspace
  for (const kind of ['merge', 'revert', 'cherry-pick'] as const) {
    // An abort at a conflict of ours would take the person's away.
    if ((await openIn($, folder, kind)) !== null) return stops([revertTexts.open(kind)])
  }
  const parents = await git($, folder, ['log', '-1', '--format=%P', landing])
  if (parents === 'missing' || parents.exitCode !== 0) return stops([revertTexts.refused(wordsOf(parents))])
  const isMerge = parents.stdout.trim().includes(' ')

  const changes = await changesOf($, folder, landing)
  const before = await statusOf($, folder)
  const own = await changedIn($, folder, before, changes)
  // Git writes over an ignored file without a word.
  const ignored = own.filter(({ code, letter }) => code === '!!' && letter === 'D').map(({ path }) => path)
  if (ignored.length > 0) return stops([revertTexts.ignored(ignored)])

  // The person's `revert.reference` would leave out the line by which `undoOf` finds the undo.
  const args = ['-c', 'revert.reference=false', 'revert', '--no-edit', ...(isMerge ? ['-m', '1'] : []), landing]
  const answer = await gitWithHooks($, folder, args).catch((fault: unknown) => {
    if (String(fault).includes('did not finish')) return 'late' as const
    throw fault
  })
  const isLate = answer === 'late'
  // One that was cut off behind its commit, as in the hook `post-commit`, has taken the landing back.
  const commit = isLate
    ? await undoOf($, folder, landing)
    : answer !== 'missing' && answer.exitCode === 0
      ? (await ask($, folder, ['rev-parse', 'HEAD'])).trim()
      : null
  const after = await statusOf($, folder)
  if (commit !== null) {
    // Where another program holds a file that is to go, git leaves it lying and ends with 0.
    const lying = (await changedIn($, folder, after, changes)).filter(({ letter }) => letter === 'A')
    return { kind: 'goes', commit, said: lying.length === 0 ? [] : [revertTexts.stillThere(pathsOf(lying))] }
  }

  const why = isLate ? revertTexts.late : revertTexts.refused(wordsOf(answer))
  if ((await openIn($, folder, 'revert')) !== null) {
    const aborted = await git($, folder, ['revert', '--abort'])
    if (aborted === 'missing' || aborted.exitCode !== 0) return stops([why, revertTexts.notAborted(wordsOf(aborted))])
    const conflicts = after.filter(({ code }) => /U|AA|DD/.test(code))
    return conflicts.length > 0 ? { kind: 'conflict', paths: pathsOf(conflicts) } : stops([why, revertTexts.unchanged])
  }
  if (!isLate && answer !== 'missing' && answer.exitCode === 1) return stops([revertTexts.notHeld, why])

  // With an edit of the person's in a file of the landing nothing is put back, since it would go with it.
  if (own.length === 0) await putBack($, folder, await leftBy($, folder, before, changes))
  const left = await leftBy($, folder, before, changes)
  const held = isLate || answer === 'missing' ? null : heldFileIn(answer.stderr)
  return stops([
    why,
    ...(own.length === 0 ? [] : [revertTexts.unsaved(pathsOf(own))]),
    ...(held === null ? [] : [revertTexts.held(held)]),
    left.length === 0 ? revertTexts.unchanged : revertTexts.left(pathsOf(left)),
  ])
}

/** A line of `git status`: its two letters and its path, which ends with `/` for a folder. */
interface StatusLine {
  readonly code: string
  readonly path: string
}

const pathsOf = (lines: readonly { readonly path: string }[]): readonly string[] => lines.map(({ path }) => path)

/** Every file that is staged, changed, new or ignored. An ignored folder stands for all in it. */
async function statusOf($: EngineInterface, folder: string): Promise<readonly StatusLine[]> {
  const options = ['--porcelain', '-z', '-uall', '--no-renames', '--ignored=matching']
  return (await ask($, folder, ['status', ...options]))
    .split('\0')
    .filter((line) => line !== '')
    .map((line) => ({ code: line.slice(0, 2), path: line.slice(3) }))
}

/** A path the landing changed, with git's letter for what it did there: `A` it is new, `D` it is gone. */
interface Change {
  readonly path: string
  readonly letter: string
}

async function changesOf($: EngineInterface, folder: string, landing: string): Promise<readonly Change[]> {
  const options = ['--raw', '-z', '--no-renames', '--no-abbrev']
  const raw = await ask($, folder, ['diff', ...options, `${landing}^`, landing])
  return [...raw.matchAll(/:\S+ \S+ \S+ \S+ ([A-Z])\0([^\0]+)\0/g)].map(([, letter = '', path = '']) => ({
    letter,
    path,
  }))
}

/** Those of the landing's paths at which the folder holds something that its last commit does not. */
async function changedIn(
  $: EngineInterface,
  folder: string,
  status: readonly StatusLine[],
  changes: readonly Change[],
): Promise<readonly (StatusLine & Change)[]> {
  const found: (StatusLine & Change)[] = []
  for (const change of changes) {
    const { path } = change
    const line = status.find((one) => one.path === path || (one.path.endsWith('/') && path.startsWith(one.path)))
    if (line === undefined) continue
    if (line.path === path || (await $.fs.exists(`${folder}/${path}`))) found.push({ ...change, code: line.code })
  }
  return found
}

/**
 * What a revert without its commit changed since `before`: at a path of the landing, or staged elsewhere, as git does where
 * a file was renamed since. Any other change that came meanwhile is the person's.
 */
async function leftBy(
  $: EngineInterface,
  folder: string,
  before: readonly StatusLine[],
  changes: readonly Change[],
): Promise<readonly StatusLine[]> {
  const status = await statusOf($, folder)
  const inLanding = await changedIn($, folder, status, changes)
  const elsewhere = status.filter(
    ({ code, path }) => /^[MTADRC]/.test(code) && !inLanding.some((one) => one.path === path),
  )
  return [...inLanding, ...elsewhere].filter(
    ({ code, path }) => !before.some((one) => one.path === path && one.code === code),
  )
}

/** Puts these paths back from `HEAD`, in the index and on the disk. What cannot go back is still there afterwards. */
async function putBack($: EngineInterface, folder: string, lines: readonly StatusLine[]): Promise<void> {
  const isUnknown = ({ code }: StatusLine): boolean => code === '??' || code === '!!'
  const known = lines.filter((line) => !isUnknown(line))
  if (known.length > 0) {
    const options = ['--source=HEAD', '--staged', '--worktree', '--pathspec-from-file=-', '--pathspec-file-nul']
    const stdin = known.map(({ path }) => `${path}\0`).join('')
    await git($, folder, ['--literal-pathspecs', 'restore', ...options], { stdin })
  }
  for (const { path } of lines.filter(isUnknown)) await $.fs.remove(`${folder}/${path}`).catch(() => undefined)
}

/** The commit that git merges, reverts or picks in this folder just now, or `null`. */
async function openIn(
  $: EngineInterface,
  folder: string,
  kind: 'merge' | 'revert' | 'cherry-pick',
): Promise<string | null> {
  const name = `${kind.toUpperCase().replace('-', '_')}_HEAD`
  const answer = await git($, folder, ['rev-parse', '--verify', '--quiet', name])
  return answer !== 'missing' && answer.exitCode === 0 ? answer.stdout.trim() : null
}

/** What git prints. That it fails is a fault here, since each question has an answer. */
async function ask($: EngineInterface, folder: string, args: readonly string[]): Promise<string> {
  const answer = await git($, folder, args)
  if (answer === 'missing' || answer.exitCode !== 0) throw new Error(`git ${args[0] ?? ''}: ${wordsOf(answer)}`)
  return answer.stdout
}

const wordsOf = (answer: GitResult | 'missing'): string =>
  answer === 'missing' ? revertTexts.noGit : `${answer.stdout}\n${answer.stderr}`.trim()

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
