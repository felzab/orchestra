// The step forward of the checkout to a newer commit of its base. What stops it leaves the folder as it was.
import type { EngineInterface } from 'claude-code'
import type { Phase } from '../core/types.ts'
import { landingBarTexts } from '../text/landing-bars.ts'
import { mergeTexts } from '../text/merge.ts'
import { git, type GitResult, isIn } from './git.ts'
import { heldFileIn } from './held-file.ts'
import { gitWithHooks, isLate } from './hooks.ts'
import { branchAt } from './landing-bars.ts'

/**
 * Has the checkout follow to a commit made elsewhere on its last one, by a fast-forward. Unlike a merge that has to make a commit it neither stashes nor resets (git-merge, "FAST-FORWARD MERGE"), so
 * each change of the person's stays, staged, hidden or in a file that is held. Git refuses over one that the commit changes
 * too, and with the option over an ignored file as well. Where it stops, every file is as before but those it names.
 */
export async function bringIn(
  $: EngineInterface,
  { folder, branch, tip, commit }: Readonly<Record<'folder' | 'branch' | 'tip' | 'commit', string>>,
): Promise<Phase> {
  // The hooks can have taken minutes.
  const at = await branchAt($, folder)
  if (at.kind === 'stops') return at
  if (at.branch !== branch) return { kind: 'stops', text: landingBarTexts.otherBranch(at.branch, branch) }
  // Git would refuse too, with the hint to merge or rebase in the person's folder.
  if ((await printed($, folder, ['rev-parse', 'HEAD'])).trim() !== tip) {
    return { kind: 'stops', text: mergeTexts.moved(branch) }
  }

  // Git would go through beside this one alone, and delete the message it was to be committed with.
  if ((await printed($, folder, ['rev-parse', '--verify', '--quiet', 'REVERT_HEAD'])) !== '') return { kind: 'stops', text: mergeTexts.openRevert }

  const changes = await changesOf($, folder, tip, commit)
  const lacking = await lackingIn($, folder, changes)
  const status = await statusOf($, folder)
  const own = status.map(({ path }) => path)
  const ended = await stepForward($, folder, commit)
  if (await isIn($, folder, commit, 'HEAD', 'no')) {
    return { kind: 'goes', said: await nameLying($, folder, changes) }
  }

  const { halfWay, unlike } = await putBackChanged($, folder, changes, own)
  const lying = await clearNew($, folder, changes, lacking)
  if (ended.kind === 'broke') throw ended.fault
  const words = ended.kind === 'answered' ? (failureOf(ended.answer) ?? '') : null
  const held = words === null ? null : heldFileIn(words)
  const isOfPerson = /would (?:be overwritten|lose untracked)/.test(words ?? '')
  const halfStaged = pathsWith(halfStagedCode, status).filter((path) => changes.some((one) => one.path === path))
  const reasons = [
    words === null ? mergeTexts.late : mergeTexts.refused(words),
    ...(held === null ? [] : [mergeTexts.held(`${folder}/${held}`)]),
    ...(isOfPerson ? [mergeTexts.ofPerson] : []),
    ...(isOfPerson && halfStaged.length > 0 ? [mergeTexts.halfStaged(halfStaged)] : []),
    ...(halfWay.length === 0 ? [] : [mergeTexts.halfWay(halfWay)]),
    ...(unlike.length === 0 ? [] : [mergeTexts.changedByOther(unlike)]),
    ...(lying.length === 0 ? [] : [mergeTexts.lying(lying.map((path) => `${folder}/${path}`))]),
  ]
  return { kind: 'stops', text: reasons.join('\n\n') }
}

/**
 * Puts back each file that git had written before another program's hold stopped it. One in which the person had a change
 * before, `own`, is none of them. It gives those that could not be put back, `halfWay`, and `unlike`, each that was changed
 * since and holds something else than the new commit: that is somebody's work, and it stays.
 */
async function putBackChanged(
  $: EngineInterface,
  folder: string,
  changes: readonly Changed[],
  own: readonly string[],
): Promise<{ readonly halfWay: readonly string[]; readonly unlike: readonly string[] }> {
  const blobs = new Map(changes.filter(({ letter }) => letter !== 'A').map(({ path, blob }) => [path, blob]))
  const look = async () => {
    const lines = (await statusOf($, folder)).filter(({ path }) => blobs.has(path) && !own.includes(path))
    const [gone, changed] = [pathsWith(/^.D/, lines), pathsWith(/^.[^D]/, lines)]
    const now = await blobsOf($, folder, changed)
    // Git gives a file that is gone the name of no content, in noughts.
    const isNew = (path: string, index: number): boolean => now[index] === blobs.get(path)
    const halfWay = [...gone.filter((path) => /^0+$/.test(blobs.get(path) ?? '')), ...changed.filter(isNew)]
    return { halfWay, unlike: pathsWith(/./, lines).filter((path) => !halfWay.includes(path)) }
  }
  const found = await look()
  if (found.halfWay.length === 0) return found
  const stdin = found.halfWay.map((path) => `${path}\0`).join('')
  const byInput = ['--pathspec-from-file=-', '--pathspec-file-nul']
  await git($, folder, ['--literal-pathspecs', 'checkout', ...byInput], { stdin })
  return look()
}

/**
 * Names each file that a step which went through deletes and another program holds: git warns, leaves it lying and ends
 * with 0.
 */
async function nameLying($: EngineInterface, folder: string, changes: readonly Changed[]): Promise<readonly string[]> {
  const deleted = changes.filter(({ letter }) => letter === 'D').map(({ path }) => path)
  const there = await standing($, folder, deleted)
  // Where only the case of a name changed, Windows finds the old one too, and git alone knows better.
  const untracked = there.length === 0 ? [] : pathsWith(/^\?\?/, await statusOf($, folder))
  const lying = there.filter((path) => untracked.includes(path))
  return lying.length === 0 ? [] : [mergeTexts.stillThere(lying)]
}

/** How git's step ended: with an answer, by its ten minutes, or by a fault, which counts once all is put back. */
type Ended =
  | { readonly kind: 'answered'; readonly answer: GitResult | 'missing' }
  | { readonly kind: 'late' }
  | { readonly kind: 'broke'; readonly fault: unknown }

async function stepForward($: EngineInterface, folder: string, commit: string): Promise<Ended> {
  try {
    // With the person's `merge.autoStash` git would take a change they staged out of the index, and its version with it.
    const args = ['-c', 'merge.autoStash=false', 'merge', '--ff-only', '--no-overwrite-ignore', commit]
    const answer = await gitWithHooks($, folder, args)
    return { kind: 'answered', answer }
  } catch (fault) {
    return isLate(fault) ? { kind: 'late' } : { kind: 'broke', fault }
  }
}

/** What `git status` gives a file whose staged version is not the one on the disk. */
const halfStagedCode = /^[MTARC][MTD]/

/** A path that differs between what is checked out and what comes. */
interface Changed {
  readonly path: string
  /** Git's letter for what comes there: `A` it is new, `D` it is gone. */
  readonly letter: string
  /** Git's name for the content that comes. */
  readonly blob: string
}

async function changesOf(
  $: EngineInterface,
  folder: string,
  from: string,
  to: string,
): Promise<readonly Changed[]> {
  const raw = await printed($, folder, ['diff', '--raw', '-z', '--no-renames', '--no-abbrev', from, to])
  return [...raw.matchAll(/:\S+ \S+ \S+ (\S+) ([A-Z])\0([^\0]+)\0/g)].map(([, blob = '', letter = '', path = '']) => ({
    path,
    letter,
    blob,
  }))
}

/** Those of the paths that stand on the disk. */
async function standing($: EngineInterface, folder: string, paths: readonly string[]): Promise<readonly string[]> {
  const asked = await Promise.all(paths.map(async (path) => ((await $.fs.exists(`${folder}/${path}`)) ? [path] : [])))
  return asked.flat()
}

/** Each folder above a path, the deepest first. */
const foldersOf = (path: string): readonly string[] => {
  const names = path.split('/').slice(0, -1)
  return names.map((_name, index) => names.slice(0, names.length - index).join('/'))
}

/** Each path the new commit adds, and each folder above one, that does not stand on the disk before it. */
async function lackingIn(
  $: EngineInterface,
  folder: string,
  changes: readonly Changed[],
): Promise<ReadonlySet<string>> {
  const added = changes.filter(({ letter }) => letter === 'A').flatMap(({ path }) => [path, ...foldersOf(path)])
  const there = new Set(await standing($, folder, [...new Set(added)]))
  return new Set(added.filter((path) => !there.has(path)))
}

/**
 * Takes away each new file that git left lying, as it does where another program holds a file the step changes: the next
 * one would be refused for them. One that stood there before stays, and so does one with another content than the
 * new commit's. It gives each that was not there before and still is.
 */
async function clearNew(
  $: EngineInterface,
  folder: string,
  changes: readonly Changed[],
  lacking: ReadonlySet<string>,
): Promise<readonly string[]> {
  const added = new Map(changes.filter(({ path }) => lacking.has(path)).map(({ path, blob }) => [path, blob]))
  const lying = await standing($, folder, [...added.keys()])
  if (lying.length === 0) return []
  const blobs = await blobsOf($, folder, lying)
  const own = lying.filter((path, index) => blobs[index] === added.get(path))
  // What is refused here still stands and is named, but for a folder that holds something else by now.
  const emptied = [...new Set(own.flatMap(foldersOf))].filter((path) => lacking.has(path))
  for (const path of [...own, ...emptied.sort((one, other) => other.length - one.length)]) {
    await $.fs.remove(`${folder}/${path}`).catch(() => undefined)
  }
  return standing($, folder, lying)
}

/** Git's name for what each of these files holds. */
async function blobsOf($: EngineInterface, folder: string, paths: readonly string[]): Promise<readonly string[]> {
  if (paths.length === 0) return []
  const stdin = paths.map((path) => `${path}\n`).join('')
  return (await printed($, folder, ['hash-object', '--stdin-paths'], stdin)).split('\n')
}

/** A line of `git status`: its two letters and its path. */
interface StatusLine {
  readonly code: string
  readonly path: string
}

async function statusOf($: EngineInterface, folder: string): Promise<readonly StatusLine[]> {
  // With each file of a new folder, since git would name the folder alone.
  const lines = await printed($, folder, ['status', '--porcelain', '-z', '-uall', '--no-renames'])
  return lines
    .split('\0')
    .filter((line) => line !== '')
    .map((line) => ({ code: line.slice(0, 2), path: line.slice(3) }))
}

/** Each path whose two letters are such. */
const pathsWith = (code: RegExp, status: readonly StatusLine[]): readonly string[] =>
  status.filter((line) => code.test(line.code)).map(({ path }) => path)

/** What git printed, or an empty text where it failed: the step itself then fails too and says why. */
async function printed($: EngineInterface, folder: string, args: readonly string[], stdin?: string): Promise<string> {
  const answer = await git($, folder, args, stdin === undefined ? {} : { stdin })
  return answer === 'missing' || answer.exitCode !== 0 ? '' : answer.stdout
}

/** Why git did not do what it was asked, in its own words, or `null` where it did. */
function failureOf(answer: GitResult | 'missing'): string | null {
  if (answer === 'missing') return mergeTexts.noGit
  const { exitCode, stdout, stderr } = answer
  return exitCode === 0 ? null : `${stdout}\n${stderr}`.trim()
}
