// The two merges of a landing, both made in the agent's tree, so that no merge and no abort of ours runs beside the
// person's own changes. The checkout only follows to the finished commit. What stops leaves both folders as they were.
import type { EngineInterface } from 'claude-code'
import type { Landing } from '../core/landing.ts'
import { scratchFolder, sessionCacheFolder } from '../core/paths.ts'
import { asHelper } from '../core/records.ts'
import type { Phase } from '../core/types.ts'
import { landingBarTexts } from '../text/landing-bars.ts'
import { mergeTexts } from '../text/merge.ts'
import { recordFile } from './agents.ts'
import { git, type GitResult, isIn } from './git.ts'
import { heldFileIn } from './held-file.ts'
import { gitWithHooks, isLate } from './hooks.ts'
import { branchAt } from './landing-bars.ts'
import { switchTo } from './session-cut.ts'
import { changeJson, writeText } from './store.ts'
import { endUnwritten } from './work.ts'

/**
 * For the agent's tree, which lies deeper than the project's folder: git on Windows ends a path at 260 signs otherwise,
 * and calls a file with a longer one changed. The step forward of the checkout goes without it: the person's own git may
 * not have it, and would call such a file changed from then on.
 */
const long = ['-c', 'core.longpaths=true']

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
 * of the agent's record before it answers, so that it counts at no later call as the agent's own. `shared` is the last
 * commit both branches hold: where that is the session's own last one there is nothing to merge.
 */
export async function mergeInTree($: EngineInterface, landing: Landing, shared: string | null): Promise<Phase> {
  const { scope, folder, agent } = landing
  const refusal = await putBackSetUp($, landing)
  if (refusal !== null) return stop(landing, { reasons: [mergeTexts.refused(refusal)] })
  if (shared === landing.sessionTip) return { kind: 'goes', said: [] }
  const merged = await merge($, landing)
  if (merged.kind === 'stopped') return stop(landing, merged)
  const { commit, said } = merged
  if (commit === null) return { kind: 'goes', said }
  const noted = await changeJson($, scope, recordFile(folder, agent.name), asHelper, (old) =>
    old === null ? null : { landCommits: [...(old.landCommits ?? []), commit] },
  )
  const unnoted = endUnwritten(noted)
  if (unnoted === null) return { kind: 'goes', said }
  // The next call would find the branch merged and note nothing, so the merge goes too, and that call makes it anew.
  const { isBack, said: left } = await takeBack($, landing, ['reset', '--merge', `${commit}^1`])
  return stop(landing, { reasons: [isBack ? mergeTexts.unnoted(unnoted.text) : unnoted.text, ...left] })
}

/** Merges the agent's branch into the session's and has the session's checkout follow. It gives the landing's commit. */
export async function mergeLast($: EngineInterface, landing: Landing): Promise<Phase<{ readonly commit: string }>> {
  const made = await makeLanding($, landing)
  if (made.kind === 'stops') return made
  const { scope, sessionBranch: branch, sessionTip: tip } = landing
  const brought = await bringIn($, { folder: scope.place.workspace, branch, tip, commit: made.commit })
  if (brought.kind === 'stops') return stop(landing, { reasons: [brought.text, ...made.said] })
  return { ...made, said: [...made.said, ...brought.said] }
}

/**
 * Makes the landing's commit in the agent's tree, on the session's last commit with no branch checked out, and has the
 * tree back on its own branch before it answers. The agent's branch holds the session's by now, so there is no conflict.
 */
async function makeLanding($: EngineInterface, landing: Landing): Promise<Phase<{ readonly commit: string }>> {
  const { tree, sessionBranch, sessionTip } = landing
  // A file that the agent took out of Git and has ignored now stands where the session's commit has it. Git may write over
  // that one alone, since it is the copy's.
  const switched = await switchTo($, tree.path, ['--overwrite-ignore', '--detach', sessionTip])
  // The words git would choose on the session's branch. `--into-name` says the same from git 2.35 on alone.
  const named = ['-m', `Merge branch '${tree.branch}' into ${sessionBranch}`]
  const ended = switched.kind === 'done' ? await runMerge($, tree.path, tree.branch, named) : null
  const at = ended === null ? sessionTip : (await printed($, tree.path, ['rev-parse', 'HEAD'])).trim()
  const { isBack, said } = await goBack($, landing)
  // One that was cut off behind its commit, as in the hook `post-merge`, is made.
  if (at !== sessionTip && at !== '') {
    return isBack ? { kind: 'goes', said, commit: at } : stop(landing, { reasons: said })
  }

  if (ended?.kind === 'broke') throw ended.fault
  const words =
    switched.kind !== 'done' ? switched.words : ended?.kind === 'answered' ? (failureOf(ended.answer) ?? '') : null
  if (words === '') return { kind: 'stops', text: mergeTexts.nothingNew(tree.branch) }
  // Nothing uncommitted stands in the way there but a file the switch could not take away, since another program holds it.
  const left = /untracked working tree files would be overwritten by merge:\n\t(.+)$/m.exec(words ?? '')?.[1] ?? null
  const held = heldFileIn(words ?? '') ?? left
  return stop(landing, {
    reasons: [
      words === null ? mergeTexts.late : `${mergeTexts.inCopy(tree.path)} ${mergeTexts.refused(words)}`,
      ...(held === null ? [] : [mergeTexts.held(`${tree.path}/${held}`)]),
      ...said,
    ],
  })
}

/**
 * Brings the agent's tree back onto its own branch from wherever the last merge left it, also by a kill: on no branch, with
 * the merge open, staged or made. What was changed meanwhile in a file, as by a hook, comes along, or is kept as a patch
 * where git would not take it along. Without `mayForce` the tree stays as it stands where git refuses the switch.
 */
export async function goBack($: EngineInterface, landing: PatchPlace, mayForce = true): Promise<TakenBack> {
  const { path, branch } = landing.tree
  const switched = await switchTo($, path, ['--no-guess', branch])
  if (switched.kind !== 'refused') return { isBack: true, said: [] }
  if (!mayForce) return { isBack: false, said: [mergeTexts.offBranch(path, branch, switched.words)] }
  const differing = await printed($, path, ['diff', '--name-only', '--no-renames', '-z', branch])
  const unlike = differing.split('\0')
  const changed = pathsWith(/^.[MTD]/, await statusOf($, path)).filter((one) => unlike.includes(one))
  const patch = changed.length === 0 ? null : await keepPatch($, landing, changed)
  if (changed.length > 0 && patch === null) {
    return { isBack: false, said: [mergeTexts.offBranch(path, branch, switched.words)] }
  }
  // It ends an open merge too, and a file that another program holds stops it only behind the switch.
  const forced = failureOf(await git($, path, [...long, 'checkout', '--force', branch, '--']))
  const at = await branchAt($, path)
  const isBack = at.kind === 'goes' && at.branch === branch
  return {
    isBack,
    said: [
      ...(isBack ? [] : [mergeTexts.offBranch(path, branch, forced ?? switched.words)]),
      ...(patch === null ? [] : [mergeTexts.changedMeanwhile(patch, changed)]),
    ],
  }
}

/**
 * Has the session's checkout follow to a commit made elsewhere on its last one, a landing's or an undo's, by a
 * fast-forward. Unlike a merge that has to make a commit it neither stashes nor resets (git-merge, "FAST-FORWARD MERGE"), so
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
  if ((await openIn($, folder, 'REVERT_HEAD')) !== '') return { kind: 'stops', text: mergeTexts.openRevert }

  const changes = await changesOf($, folder, tip, commit)
  const lacking = await lackingIn($, folder, changes)
  const status = await statusOf($, folder)
  const own = status.map(({ path }) => path)
  const ended = await runAsMerge($, folder, ['--ff-only', '--no-overwrite-ignore', commit])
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
 * since and holds something else than the landing: that is somebody's work, and it stays.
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
    const isLanding = (path: string, index: number): boolean => now[index] === blobs.get(path)
    const halfWay = [...gone.filter((path) => /^0+$/.test(blobs.get(path) ?? '')), ...changed.filter(isLanding)]
    return { halfWay, unlike: pathsWith(/./, lines).filter((path) => !halfWay.includes(path)) }
  }
  const found = await look()
  if (found.halfWay.length === 0) return found
  const stdin = found.halfWay.map((path) => `${path}\0`).join('')
  const byInput = ['--pathspec-from-file=-', '--pathspec-file-nul']
  await git($, folder, ['--literal-pathspecs', 'checkout', ...byInput], { stdin })
  return look()
}

function stop(
  { agent, tree, sessionBranch }: Landing,
  { reasons, isConflict = false }: Pick<Stopped, 'reasons'> & Partial<Stopped>,
): Phase<never> {
  const settle = isConflict ? [mergeTexts.settle(sessionBranch, agent.name, tree.path)] : []
  return { kind: 'stops', text: [...reasons, ...settle, mergeTexts.kept(agent.name, tree.path)].join('\n\n') }
}

/**
 * Unstages what the set-up staged and puts back each tracked file it changed, since git refuses either merge beside the one
 * and over the other, and gives git's words where it could not. A new file of the set-up's stays. `land` has looked before that nothing in the tree changed since the set-up, so what git still names of its
 * files is the set-up's work alone, and one the agent committed is not among them.
 */
async function putBackSetUp($: EngineInterface, { tree, leftBySetUp }: Landing): Promise<string | null> {
  if (leftBySetUp.files.length === 0) return null
  const unstaged = failureOf(await git($, tree.path, ['reset']))
  if (unstaged !== null) return unstaged
  const changed = leftBySetUp.files.filter(({ isNew }) => !isNew).map(({ path }) => path)
  const paths = (await statusOf($, tree.path)).map(({ path }) => path).filter((path) => changed.includes(path))
  if (paths.length === 0) return null
  const answer = await git($, tree.path, ['--literal-pathspecs', 'checkout', 'HEAD', '--', ...paths])
  return failureOf(answer)
}

/** Merges the session's branch into the agent's, in its tree. Whatever ends it without a commit, all is put back first. */
async function merge($: EngineInterface, landing: Landing): Promise<Merged> {
  const { path: folder } = landing.tree
  const branch = landing.sessionBranch
  const [tip = '', theirs = ''] = (await printed($, folder, ['rev-parse', 'HEAD', branch])).split('\n')
  const changes = await changesOf($, folder, 'HEAD', theirs)
  const lacking = await lackingIn($, folder, changes)
  const ended = await runMerge($, folder, branch)
  const words = ended.kind === 'answered' ? failureOf(ended.answer) : null
  const isCutOff = ended.kind !== 'answered'
  if (!isCutOff && words === null) return madeOf($, folder, tip, changes)

  if (isCutOff && (await isIn($, folder, theirs, 'HEAD', 'no'))) {
    // Cut off behind its commit, as in the hook `post-merge`. Git still calls the merge open, and an abort would throw
    // away what was staged since, so it is told to forget the merge and leave every file.
    if ((await openIn($, folder, 'MERGE_HEAD')) === theirs) await git($, folder, ['merge', '--quit'])
    return madeOf($, folder, tip, changes)
  }
  const { conflicts, isBack, said } = await putBack($, landing, { theirs, isCutOff })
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
      ...(held === null ? [] : [mergeTexts.held(`${folder}/${held}`)]),
      ...said,
      ...(lying.length === 0 ? [] : [mergeTexts.lying(lying.map((path) => `${folder}/${path}`))]),
    ],
  }
}

/** What a merge that went through comes to. */
async function madeOf(
  $: EngineInterface,
  folder: string,
  tip: string,
  changes: readonly Changed[],
): Promise<Exclude<Merged, Stopped>> {
  const commit = (await printed($, folder, ['rev-parse', 'HEAD'])).trim()
  return { kind: 'merged', commit: commit === tip ? null : commit, said: await nameLying($, folder, changes) }
}

/**
 * Names each file that a merge which went through deletes and another program holds: git warns, leaves it lying and ends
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

/** How git's merge ended: with an answer, by its ten minutes, or by a fault, which counts once all is put back. */
type Ended =
  | { readonly kind: 'answered'; readonly answer: GitResult | 'missing' }
  | { readonly kind: 'late' }
  | { readonly kind: 'broke'; readonly fault: unknown }

function runMerge($: EngineInterface, folder: string, branch: string, message: readonly string[] = []): Promise<Ended> {
  return runAsMerge($, folder, ['--no-ff', '--no-edit', ...message, branch], long)
}

async function runAsMerge(
  $: EngineInterface,
  folder: string,
  args: readonly string[],
  options: readonly string[] = [],
): Promise<Ended> {
  try {
    // With the person's `merge.autoStash` git would take a change they staged out of the index, and its version with it.
    const answer = await gitWithHooks($, folder, ['-c', 'merge.autoStash=false', ...options, 'merge', ...args])
    return { kind: 'answered', answer }
  } catch (fault) {
    return isLate(fault) ? { kind: 'late' } : { kind: 'broke', fault }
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
}

/** Takes back the merge of `theirs`, where it stands open. One of another commit is not the landing's and stays. */
async function putBack(
  $: EngineInterface,
  landing: Landing,
  { theirs, isCutOff }: { readonly theirs: string; readonly isCutOff: boolean },
): Promise<PutBack> {
  const { path: folder } = landing.tree
  const nothing: PutBack = { conflicts: [], isBack: true, said: [] }
  const open = await openIn($, folder, 'MERGE_HEAD')
  const status = await statusOf($, folder)
  if (open !== '' && open === theirs) {
    const conflicts = pathsWith(/U|AA|DD/, status)
    return { ...nothing, conflicts, ...(await takeBack($, landing, ['merge', '--abort'])) }
  }
  // Git writes MERGE_HEAD only after the hook `pre-merge-commit`, so one cut off in that hook stands staged without it.
  if (!isCutOff || open !== '' || pathsWith(/^[MTADRC]/, status).length === 0) return nothing
  return { ...nothing, ...(await takeBack($, landing, ['reset', '--merge'])) }
}

/** What `git status` gives a file whose staged version is not the one on the disk. */
const halfStagedCode = /^[MTARC][MTD]/

/**
 * Takes a merge in the agent's tree back by this command of git's, `merge --abort` or `reset --merge`. Git refuses that
 * over a file changed since it staged it, as by a hook that reformats a file and then refuses the commit. Then what stands
 * on the disk is kept as a patch in the agent's scratch folder, and the file taken back to what git staged. Git writes the
 * patch itself, since a text handed through here loses each byte that is not UTF-8.
 */
export async function takeBack(
  $: EngineInterface,
  landing: PatchPlace,
  command: readonly string[],
): Promise<TakenBack> {
  const { path: folder } = landing.tree
  const words = failureOf(await git($, folder, [...long, ...command]))
  if (words === null) return { isBack: true, said: [] }
  const stands: TakenBack = { isBack: false, said: [mergeTexts.notPutBack(folder, words)] }
  const changed = pathsWith(halfStagedCode, await statusOf($, folder))
  const patch = changed.length === 0 ? null : await keepPatch($, landing, changed)
  if (patch === null) return stands
  const cleared = await git($, folder, ['--literal-pathspecs', 'checkout', '--', ...changed])
  const again = failureOf(cleared) ?? failureOf(await git($, folder, [...long, ...command]))
  const said = [mergeTexts.changedMeanwhile(patch, changed)]
  return again === null
    ? { isBack: true, said }
    : { isBack: false, said: [mergeTexts.notPutBack(folder, again), ...said] }
}

type PatchPlace = Pick<Landing, 'scope' | 'work' | 'agent' | 'tree'>

/** Keeps what these files of the tree hold beyond what is staged as a patch in the agent's scratch folder, or `null`. */
async function keepPatch(
  $: EngineInterface,
  { scope, work, agent, tree }: PatchPlace,
  changed: readonly string[],
): Promise<string | null> {
  const scratch = scratchFolder(sessionCacheFolder(scope.place.roots, work, agent.session), agent.name)
  const patch = `${scratch}/changed-in-merge-${String(await $.clock.now())}.patch`
  // Git makes no folder for it.
  if ((await writeText($, scope, patch, '')).kind !== 'written') return null
  const own = ['--binary', '--no-ext-diff', '--no-textconv', `--output=${patch}`]
  const kept = await git($, tree.path, ['--literal-pathspecs', 'diff', ...own, '--', ...changed])
  return failureOf(kept) === null ? patch : null
}

/** The commit whose merge or revert stands open in the folder, or an empty text. */
async function openIn($: EngineInterface, folder: string, name: 'MERGE_HEAD' | 'REVERT_HEAD'): Promise<string> {
  return (await printed($, folder, ['rev-parse', '--verify', '--quiet', name])).trim()
}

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
  theirs: string,
): Promise<readonly Changed[]> {
  if (theirs === '') return []
  const raw = await printed($, folder, ['diff', '--raw', '-z', '--no-renames', '--no-abbrev', from, theirs])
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

export async function statusOf($: EngineInterface, folder: string): Promise<readonly StatusLine[]> {
  // With each file of a new folder, since git would name the folder alone.
  const lines = await printed($, folder, ['status', '--porcelain', '-z', '-uall', '--no-renames'])
  return lines
    .split('\0')
    .filter((line) => line !== '')
    .map((line) => ({ code: line.slice(0, 2), path: line.slice(3) }))
}

/** Each path whose two letters are such. */
export const pathsWith = (code: RegExp, status: readonly StatusLine[]): readonly string[] =>
  status.filter((line) => code.test(line.code)).map(({ path }) => path)

/** What git printed, or an empty text where it failed: the merge itself then fails too and says why. */
async function printed($: EngineInterface, folder: string, args: readonly string[], stdin?: string): Promise<string> {
  const answer = await git($, folder, [...long, ...args], stdin === undefined ? {} : { stdin })
  return answer === 'missing' || answer.exitCode !== 0 ? '' : answer.stdout
}

/** Why git did not do what it was asked, in its own words, or `null` where it did. */
function failureOf(answer: GitResult | 'missing'): string | null {
  if (answer === 'missing') return mergeTexts.noGit
  const { exitCode, stdout, stderr } = answer
  return exitCode === 0 ? null : `${stdout}\n${stderr}`.trim()
}
