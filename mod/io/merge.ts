// The two merges of a landing. One that stops leaves the checkout and the agent's tree as they were.
import type { EngineInterface } from 'claude-code'
import type { Landing } from '../core/landing.ts'
import { scratchFolder, sessionCacheFolder } from '../core/paths.ts'
import { asHelper } from '../core/records.ts'
import type { Phase } from '../core/types.ts'
import { mergeTexts } from '../text/merge.ts'
import { recordFile } from './agents.ts'
import { git, type GitResult } from './git.ts'
import { heldFileIn } from './held-file.ts'
import { gitWithHooks } from './hooks.ts'
import { changeJson, writeText } from './store.ts'
import { endUnwritten } from './work.ts'

/** What a merge came to. */
type Merged =
  /** `commit` is `null` where the branch was in the checkout's already, so that git made none. */
  { readonly kind: 'merged'; readonly commit: string | null; readonly said: readonly string[] } | Stopped

interface Stopped {
  readonly kind: 'stopped'
  readonly isConflict: boolean
  readonly reasons: readonly string[]
}

/**
 * Merges the session's branch into the agent's, in the agent's tree. The commit it makes there is added to `landCommits`
 * of the agent's record before it answers, so that it counts at no later call as the agent's own.
 */
export async function mergeInTree($: EngineInterface, landing: Landing): Promise<Phase> {
  const { scope, folder, agent, tree, sessionBranch } = landing
  const refusal = await putBackSetUp($, landing)
  if (refusal !== null) return stop(landing, { reasons: [mergeTexts.refused(refusal)] })
  const merged = await merge($, landing, tree.path, sessionBranch)
  if (merged.kind === 'stopped') return stop(landing, merged)
  const { commit, said } = merged
  if (commit === null) return { kind: 'goes', said }
  const noted = await changeJson($, scope, recordFile(folder, agent.name), asHelper, (old) =>
    old === null ? null : { landCommits: [...(old.landCommits ?? []), commit] },
  )
  const unnoted = endUnwritten(noted)
  if (unnoted === null) return { kind: 'goes', said }
  // The next call would find the branch merged and note nothing, so the merge goes too, and that call makes it anew.
  const { isBack, said: left } = await takeBack($, landing, tree.path, ['reset', '--merge', `${commit}^1`])
  return stop(landing, { reasons: [isBack ? mergeTexts.unnoted(unnoted.text) : unnoted.text, ...left] })
}

/** Merges the agent's branch into the session's, in the session's checkout, and gives the landing's commit. */
export async function mergeLast($: EngineInterface, landing: Landing): Promise<Phase<{ readonly commit: string }>> {
  const merged = await merge($, landing, landing.scope.place.workspace, landing.tree.branch)
  if (merged.kind === 'stopped') return stop(landing, merged)
  const { commit, said } = merged
  return commit === null
    ? { kind: 'stops', text: mergeTexts.nothingNew(landing.tree.branch) }
    : { kind: 'goes', said, commit }
}

function stop(
  { agent, tree, sessionBranch }: Landing,
  { reasons, isConflict = false }: Pick<Stopped, 'reasons'> & Partial<Stopped>,
): Phase<never> {
  const settle = isConflict ? [mergeTexts.settle(sessionBranch, agent.name, tree.path)] : []
  return { kind: 'stops', text: [...reasons, ...settle, mergeTexts.kept(agent.name, tree.path)].join('\n\n') }
}

/**
 * Puts back each tracked file that the set-up changed, since git refuses a merge over it, and gives git's words where it
 * could not. `land` has looked before that nothing in the tree changed since the set-up, so what git still names of its
 * files is the set-up's work alone, and one the agent committed is not among them.
 */
async function putBackSetUp($: EngineInterface, { tree, leftBySetUp }: Landing): Promise<string | null> {
  const changed = leftBySetUp.files.filter(({ isNew }) => !isNew).map(({ path }) => path)
  if (changed.length === 0) return null
  const paths = (await statusOf($, tree.path)).map(({ path }) => path).filter((path) => changed.includes(path))
  if (paths.length === 0) return null
  const answer = await git($, tree.path, ['--literal-pathspecs', 'checkout', 'HEAD', '--', ...paths])
  return failureOf(answer)
}

/** Merges the branch into what the folder has checked out. Whatever ends it without a commit, all is put back first. */
async function merge($: EngineInterface, landing: Landing, folder: string, branch: string): Promise<Merged> {
  const [tip = '', theirs = ''] = (await printed($, folder, ['rev-parse', 'HEAD', branch])).split('\n')
  const changes = await changesOf($, folder, theirs)
  const lacking = await lackingIn($, folder, changes)
  const ended = await runMerge($, folder, branch)
  const words = ended.kind === 'answered' ? failureOf(ended.answer) : null
  const isCutOff = ended.kind !== 'answered'
  if (!isCutOff && words === null) return made($, folder, tip, changes)

  if (isCutOff && (await isIn($, folder, theirs))) {
    // Cut off behind its commit, as in the hook `post-merge`. Git still calls the merge open, and an abort would throw
    // away what was staged since, so it is told to forget the merge and leave every file.
    if ((await openMergeIn($, folder)) === theirs) await git($, folder, ['merge', '--quit'])
    return made($, folder, tip, changes)
  }
  const { conflicts, halfStaged, isBack, said } = await putBack($, landing, folder, { theirs, isCutOff })
  // A merge that still stands open needs its new files.
  const lying = isBack ? await clearNew($, folder, changes, lacking) : []
  if (ended.kind === 'broke') throw ended.fault
  const held = ended.kind === 'answered' && ended.answer !== 'missing' ? heldFileIn(ended.answer.stderr) : null
  const why = words === null ? mergeTexts.late : mergeTexts.refused(words)
  return {
    kind: 'stopped',
    isConflict: conflicts.length > 0,
    reasons: [
      conflicts.length > 0 ? mergeTexts.conflict(conflicts) : why,
      ...(held === null ? [] : [mergeTexts.held(held)]),
      ...(halfStaged.length === 0 ? [] : [mergeTexts.halfStaged(halfStaged)]),
      ...said,
      ...(lying.length === 0 ? [] : [mergeTexts.lying(lying)]),
    ],
  }
}

/**
 * What a merge that went through comes to. Where another program holds a file that the merge deletes, git warns, leaves it
 * lying and ends with 0, so each of those is named.
 */
async function made($: EngineInterface, folder: string, tip: string, changes: readonly Changed[]): Promise<Merged> {
  const commit = (await printed($, folder, ['rev-parse', 'HEAD'])).trim()
  const deleted = changes.filter(({ letter }) => letter === 'D').map(({ path }) => path)
  const there = await standing($, folder, deleted)
  // Where only the case of a name changed, Windows finds the old one too, and git alone knows better.
  const untracked = there.length === 0 ? [] : pathsWith(/^\?\?/, await statusOf($, folder))
  const lying = there.filter((path) => untracked.includes(path))
  return {
    kind: 'merged',
    commit: commit === tip ? null : commit,
    said: lying.length === 0 ? [] : [mergeTexts.stillThere(lying)],
  }
}

/** How git's merge ended: with an answer, by its ten minutes, or by a fault, which counts once all is put back. */
type Ended =
  | { readonly kind: 'answered'; readonly answer: GitResult | 'missing' }
  | { readonly kind: 'late' }
  | { readonly kind: 'broke'; readonly fault: unknown }

async function runMerge($: EngineInterface, folder: string, branch: string): Promise<Ended> {
  // With the person's `merge.autoStash` git would take a change they staged out of the index, and its version with it.
  const args = ['-c', 'merge.autoStash=false', 'merge', '--no-ff', '--no-edit', branch]
  try {
    return { kind: 'answered', answer: await gitWithHooks($, folder, args) }
  } catch (fault) {
    return String(fault).includes('did not finish') ? { kind: 'late' } : { kind: 'broke', fault }
  }
}

/** Whether a merge is out of the folder again, and what the result has to say of it. */
interface TakenBack {
  readonly isBack: boolean
  readonly said: readonly string[]
}

/** What a merge that made no commit left in git. */
interface PutBack extends TakenBack {
  readonly conflicts: readonly string[]
  /** Each file of the person's whose staged version is not the one on the disk, where git refused before it began. */
  readonly halfStaged: readonly string[]
}

/** Takes back the merge of `theirs`, where it stands open. One of another commit is the person's own and stays. */
async function putBack(
  $: EngineInterface,
  landing: Landing,
  folder: string,
  { theirs, isCutOff }: { readonly theirs: string; readonly isCutOff: boolean },
): Promise<PutBack> {
  const nothing: PutBack = { conflicts: [], halfStaged: [], isBack: true, said: [] }
  const open = await openMergeIn($, folder)
  const status = await statusOf($, folder)
  if (open !== '' && open === theirs) {
    const conflicts = pathsWith(/U|AA|DD/, status)
    return { ...nothing, conflicts, ...(await takeBack($, landing, folder, ['merge', '--abort'])) }
  }
  if (open !== '') return nothing
  if (!isCutOff) return { ...nothing, halfStaged: pathsWith(halfStagedCode, status) }
  // Git writes MERGE_HEAD only after the hook `pre-merge-commit`, so one cut off in that hook stands staged without it.
  const staged = pathsWith(/^[MTADRC]/, status)
  if (staged.length === 0) return nothing
  if (await isStagedMerge($, folder, theirs)) {
    return { ...nothing, ...(await takeBack($, landing, folder, ['reset', '--merge'])) }
  }
  return { ...nothing, isBack: false, said: [mergeTexts.leftStaged(folder, staged)] }
}

/** What `git status` gives a file whose staged version is not the one on the disk. */
const halfStagedCode = /^[MTARC][MTD]/

/**
 * Takes a merge of the landing back by this command of git's, `merge --abort` or `reset --merge`. Git refuses that over a
 * file changed since it staged it, as by a hook that reformats a file and then refuses the commit. Then what stands on
 * the disk is kept as a patch in the agent's scratch folder, and the file taken back to what git staged. Git writes the
 * patch itself, since a text handed through here loses each byte that is not UTF-8.
 */
export async function takeBack(
  $: EngineInterface,
  { scope, work, agent }: Pick<Landing, 'scope' | 'work' | 'agent'>,
  folder: string,
  command: readonly string[],
): Promise<TakenBack> {
  const words = failureOf(await git($, folder, command))
  if (words === null) return { isBack: true, said: [] }
  const stands: TakenBack = { isBack: false, said: [mergeTexts.notPutBack(folder, words)] }
  const changed = pathsWith(halfStagedCode, await statusOf($, folder))
  if (changed.length === 0) return stands

  const scratch = scratchFolder(sessionCacheFolder(scope.place.roots, work, agent.session), agent.name)
  const patch = `${scratch}/changed-in-merge-${String(await $.clock.now())}.patch`
  // Git makes no folder for it.
  if ((await writeText($, scope, patch, '')).kind !== 'written') return stands
  const own = ['--binary', '--no-ext-diff', '--no-textconv', `--output=${patch}`]
  const kept = await git($, folder, ['--literal-pathspecs', 'diff', ...own, '--', ...changed])
  if (failureOf(kept) !== null) return stands
  const cleared = await git($, folder, ['--literal-pathspecs', 'checkout', '--', ...changed])
  const again = failureOf(cleared) ?? failureOf(await git($, folder, command))
  const said = [mergeTexts.changedMeanwhile(patch, changed)]
  return again === null
    ? { isBack: true, said }
    : { isBack: false, said: [mergeTexts.notPutBack(folder, again), ...said] }
}

/**
 * Whether what is staged in the folder is exactly what merging `theirs` into `HEAD` gives, so that nothing of a person's
 * is among it and `git reset --merge` takes back the merge alone. With a conflict, or with a git older than 2.38, which
 * cannot say it, the answer is no.
 */
export async function isStagedMerge($: EngineInterface, folder: string, theirs: string): Promise<boolean> {
  const staged = (await printed($, folder, ['write-tree'])).trim()
  const [merged = ''] = (await printed($, folder, ['merge-tree', '--write-tree', 'HEAD', theirs])).split('\n')
  return staged !== '' && staged === merged
}

/** The commit whose merge stands open in the folder, or an empty text. */
async function openMergeIn($: EngineInterface, folder: string): Promise<string> {
  return (await printed($, folder, ['rev-parse', '--verify', '--quiet', 'MERGE_HEAD'])).trim()
}

/** Whether the commit is in what the folder has checked out. */
async function isIn($: EngineInterface, folder: string, commit: string): Promise<boolean> {
  return failureOf(await git($, folder, ['merge-base', '--is-ancestor', commit, 'HEAD'])) === null
}

/** A path that differs between what is checked out and the branch to be merged. */
interface Changed {
  readonly path: string
  /** Git's letter for what the branch did there: `A` it is new, `D` it is gone. */
  readonly letter: string
  /** Git's name for the content the branch has there. */
  readonly blob: string
}

async function changesOf($: EngineInterface, folder: string, theirs: string): Promise<readonly Changed[]> {
  if (theirs === '') return []
  const raw = await printed($, folder, ['diff', '--raw', '-z', '--no-renames', '--no-abbrev', 'HEAD', theirs])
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

/** Each path the merge adds, and each folder above one, that does not stand on the disk before it. */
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
 * Takes away each new file that git left lying, as it does where another program holds a file the merge changes: the next
 * merge would be refused for them. One that stood there before stays, and so does one with another content than the
 * branch's. It gives each that was not there before and still is.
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
  const stdin = lying.map((path) => `${path}\n`).join('')
  const blobs = (await printed($, folder, ['hash-object', '--stdin-paths'], stdin)).split('\n')
  const own = lying.filter((path, index) => blobs[index] === added.get(path))
  // What is refused here still stands and is named, but for a folder that holds something else by now.
  const emptied = [...new Set(own.flatMap(foldersOf))].filter((path) => lacking.has(path))
  for (const path of [...own, ...emptied.sort((one, other) => other.length - one.length)]) {
    await $.fs.remove(`${folder}/${path}`).catch(() => undefined)
  }
  return standing($, folder, lying)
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

const pathsWith = (code: RegExp, status: readonly StatusLine[]): readonly string[] =>
  status.filter((line) => code.test(line.code)).map(({ path }) => path)

/** What git printed, or an empty text where it failed: the merge itself then fails too and says why. */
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
