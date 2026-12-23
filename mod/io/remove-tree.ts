// The one way a tree is removed, which no handler of an event takes: that of an agent, and that of a stage of the review.
import type { EngineInterface } from 'claude-code'
import { findOpenSession } from '../core/holder.ts'
import { takeInGroups } from '../core/groups.ts'
import { readFacts } from '../core/order.ts'
import { briefFile, workFile, workFolder } from '../core/paths.ts'
import { asHelper, asWork } from '../core/records.ts'
import type { AgentTree, Scope } from '../core/types.ts'
import { stageTreeTexts, treeReasons, treeTexts } from '../text/remove-tree.ts'
import { treeSetupTexts } from '../text/tree-setup.ts'
import { findStarted, hasEnded, recordFile, runs } from './agents.ts'
import { git, type GitResult, isIn } from './git.ts'
import { look } from './holder.ts'
import { checkedOut } from './merged-branch.ts'
import { mainCheckoutOf } from './own-places.ts'
import { removeFolder } from './remove-folder.ts'
import { reach, readJson, readText } from './store.ts'
import { branchOf } from './tree-record.ts'
import { changedBeyondSetUp, leftBySetUp, readChanges } from './tree-setup.ts'
import { listTrees } from './unlanded.ts'
import { nameFile } from './work.ts'
import { spellPath } from './workspace.ts'

/** Why a tree may go, which decides what is looked at before it does. */
type Reason = 'landed' | 'discarded' | 'unused'

/**
 * The tree in which the readers of a stage of the review read one commit, at the place the program gave it. It has no
 * branch and no agent of its own: whatever in it is not from the commit is nobody's work.
 */
interface StageTree {
  readonly path: string
}

type Removed =
  | { readonly kind: 'removed' }
  /** Something stays, the tree as it was, its folder or its branch, and this text says what and why. */
  | {
      readonly kind: 'kept'
      readonly why: string
      /**
       * Whether the removal had begun, so that the tree may no longer be whole. It begins only once the looks have found
       * nothing in the tree that would be lost. False where one of them kept everything as it was. A tree of the reason
       * `unused` in which files are only missing counts as begun, since an earlier call that was cut short leaves it so.
       */
      readonly isBegun: boolean
      /** Whether git has no such tree any more, so that its folder or its branch alone is left. */
      readonly isOffList: boolean
    }

/** The most `$.process.run` takes, in milliseconds: a tree with its packages holds tens of thousands of files. */
const gitLimit = 600_000
/** So many paths fit into one command of Windows, which holds 32,767 signs. */
const pathsAtOnce = 50

/** Why the tree stays, in a sentence of the program's own. Any other error holds the words of git or of Claude Code. */
class Stays extends Error {}

/** The reason of the lock git itself puts on a tree while it makes it, which a kill leaves there. */
export const halfMadeLock = 'initializing'

/** Where the branch of an agent's tree stands. */
export interface BranchStand {
  /** Its last commit, or `null` where there is no such branch. */
  readonly tip: string | null
  /** Whether a session's branch holds that commit. */
  readonly isLanded: boolean
}

/**
 * Removes the tree of an agent that does not run, and nothing that some branch does not hold. Its branch goes with it
 * where the session's branch holds its last commit. Otherwise the branch of discarded work stays, and for any other
 * reason the tree does. A tree or a branch that is gone already is no fault, so that a call cut short is finished by the
 * next. It throws nothing: each error is a tree that stays. `stand` is given by a caller that has just asked git for it.
 *
 * The tree of a stage goes, once it was `read`, with whatever stands in it, but for one that somebody locked.
 */
export function removeTree($: EngineInterface, scope: Scope, tree: StageTree, reason: 'read'): Promise<Removed>
export function removeTree(
  $: EngineInterface,
  scope: Scope,
  tree: AgentTree,
  reason: Reason,
  stand?: BranchStand | null,
): Promise<Removed>
export async function removeTree(
  $: EngineInterface,
  scope: Scope,
  tree: AgentTree | StageTree,
  reason: Reason | 'read',
  stand: BranchStand | null = null,
): Promise<Removed> {
  let isBegun = false
  const noteBegin = (): void => {
    isBegun = true
  }
  try {
    const left =
      reason === 'read' || !('agentId' in tree)
        ? await takeStageTree($, scope, tree.path, noteBegin)
        : await takeAway($, scope, { tree, reason, stand, noteBegin })
    return left.length === 0 ? { kind: 'removed' } : { kind: 'kept', why: left.join('\n'), isBegun, isOffList: true }
  } catch (error) {
    const words = error instanceof Error ? error.message : String(error)
    const why = error instanceof Stays ? words : treeReasons.failed(words)
    const { stays } = reason === 'read' ? stageTreeTexts : treeTexts
    return { kind: 'kept', why: stays(tree.path, why), isBegun, isOffList: false }
  }
}

interface Task {
  readonly tree: AgentTree
  readonly reason: Reason
  readonly stand: BranchStand | null
  /** Called right before the first thing goes. */
  readonly noteBegin: () => void
}

/** Looks first and takes away then. It gives a text for each thing that stays although the tree is off git's list. */
async function takeAway(
  $: EngineInterface,
  scope: Scope,
  { tree, reason, stand, noteBegin }: Task,
): Promise<readonly string[]> {
  // The removal runs from here and never from the tree: on Windows a program that stands in a folder keeps it there.
  const { workspace } = scope.place
  // First, since it says so where there is no git or no repository here, of which `listTrees` gives an empty list.
  const { tip, isLanded } = stand ?? (await standOf($, scope, tree))
  const { path, main, entry } = await findTree($, workspace, tree)
  if (entry !== undefined) await judgeEntry($, scope, entry, { tree, reason })
  const isThere = await $.fs.exists(path)
  if (tip !== null && !isLanded && reason !== 'discarded') {
    if (entry === undefined && !isThere) return [treeTexts.branchNotLanded(tree.branch)]
    throw new Stays(treeReasons.notLanded(tree.branch))
  }
  const isWhole = entry !== undefined && isThere
  const isUnchanged = isWhole && (await judgeChanges($, scope, { ...tree, path }, { reason, noteBegin }))
  const hasSubmodules = isWhole && (await judgeSubmodules($, path, main))

  // Directly before the first thing goes, since a message may have started the agent again while git was asked.
  await judgeAgent($, scope, tree.agentId)
  scope.signal.throwIfAborted()
  noteBegin()
  if (isWhole) {
    const links = await untrackedLinks($, path, hasSubmodules)
    // An error ends the removal, since git must never meet a link that stayed.
    await takeInGroups(links, (link) => $.fs.remove(link))
    await clearSetUp($, scope, { ...tree, path }, isUnchanged && links.length === 0)
    // A message may have started it since: the walk over a tree with its packages takes long, and git's removal follows.
    await judgeAgent($, scope, tree.agentId)
  }
  // Git removes a tree with submodules by force alone, and then looks at nothing itself.
  const changed = hasSubmodules ? (await readChanges($, path)).map(pathOf) : []
  if (changed.length > 0) throw new Stays(treeReasons.changed(changed))
  const words = entry === undefined ? null : await removeListed($, workspace, entry, hasSubmodules ? ['--force'] : [])
  const left = (await $.fs.exists(path)) ? [treeTexts.folderLeft(path, words)] : []
  if (tip === null || !isLanded) return left
  if ((await tipOf($, workspace, tree.branch)) !== tip) return [...left, treeTexts.branchMoved(tree.branch)]
  const refusal = refusalIn(await runGit($, workspace, ['branch', '-D', tree.branch]))
  return refusal === null ? left : [...left, treeTexts.branchLeft(tree.branch, refusal)]
}

/**
 * Takes away the tree of a stage, by force, since nothing in it is anybody's work, and its links first all the same. It
 * gives a text where the folder stays although the tree is off git's list. One that git never listed is not touched. Git
 * refuses a folder without its `.git`, as a removal that was cut short leaves it, and lets go of one that is gone.
 */
async function takeStageTree(
  $: EngineInterface,
  { place, signal }: Scope,
  path: string,
  noteBegin: () => void,
): Promise<readonly string[]> {
  const { workspace } = place
  const entry = await findStageTree($, workspace, path)
  if (entry === undefined) return (await $.fs.exists(path)) ? [stageTreeTexts.notListed(path)] : []
  if (entry.lock !== null && entry.lock !== halfMadeLock) throw new Stays(treeReasons.locked(entry.lock))
  signal.throwIfAborted()
  noteBegin()
  if (await $.fs.exists(`${path}/.git`)) {
    await takeInGroups(await linksIn($, path), (link) => $.fs.remove(`${path}/${link}`))
  } else {
    const [stayed] = await removeFolder($, path)
    if (stayed !== undefined) throw new Stays(nameFile(stayed))
  }
  // Given twice, it takes one that is locked too: https://git-scm.com/docs/git-worktree, "remove".
  const words = await removeListed($, workspace, entry, ['--force', '--force'])
  // Git stops at the first file another program holds.
  if (words !== null) await removeFolder($, path)
  return (await $.fs.exists(path)) ? [stageTreeTexts.folderLeft(path, words)] : []
}

/** The tree of a stage as git lists it, or `undefined`. */
export async function findStageTree($: EngineInterface, workspace: string, path: string): Promise<Listed | undefined> {
  const own = await spellPath($, path)
  // The folders of the stages have the same names in each session of each work.
  const end = `/${path.split('/').slice(-3).join('/')}`
  for (const entry of (await listTrees($, workspace)).filter((one) => one.path.endsWith(end))) {
    if ((await spellPath($, entry.path)) === own) return entry
  }
  return undefined
}

type Listed = Awaited<ReturnType<typeof listTrees>>[number]

/**
 * The tree's path in the one spelling, that of the main checkout, and what git lists there, if it does. A tree or a branch
 * that is not the one this agent's id names in the main checkout, as by an edited record or through a link, is refused.
 */
async function findTree(
  $: EngineInterface,
  workspace: string,
  { agentId, path, branch }: AgentTree,
): Promise<{ readonly path: string; readonly main: string; readonly entry: Listed | undefined }> {
  const listed = await listTrees($, workspace)
  // Git's list names a folder within `.git` for a project that is itself a submodule.
  const main = await mainCheckoutOf($, workspace)
  const name = `agent-${agentId}`
  const own = { path: `${main}/.claude/worktrees/${name}`, branch: branchOf(agentId) }
  if ((await spellPath($, path)) !== own.path || branch !== own.branch) {
    throw new Stays(treeReasons.notItsOwn(own.path, own.branch))
  }
  for (const entry of listed.filter((one) => one.path.endsWith(`/${name}`))) {
    if ((await spellPath($, entry.path)) === own.path) return { path: own.path, main, entry }
  }
  return { path: own.path, main, entry: undefined }
}

/** Asks git where the branch of an agent's tree stands. */
export async function standOf($: EngineInterface, scope: Scope, { agentId, branch }: AgentTree): Promise<BranchStand> {
  const tip = await tipOf($, scope.place.workspace, branch)
  return { tip, isLanded: tip !== null && (await isInSession($, scope, agentId, tip)) }
}

/** The last commit of a branch, or `null` where there is no such branch. */
export async function tipOf($: EngineInterface, folder: string, branch: string): Promise<string | null> {
  const answer = await runGit($, folder, ['rev-parse', '--verify', '--quiet', `refs/heads/${branch}`])
  if (answer !== 'missing' && answer.exitCode === 1) return null
  return printedBy(answer).trim()
}

/**
 * Whether the branch of the agent's own session holds the commit, or that of the session that is open now, onto which
 * `land` brings work of an earlier one too. An agent that no record names, as one that is not orchestra's, counts to the
 * work this conversation holds. Where no branch of theirs stands, as in a session of research or once theirs was merged and
 * went, what is checked out in the session's checkout counts.
 */
async function isInSession($: EngineInterface, scope: Scope, agentId: string, commit: string): Promise<boolean> {
  const { workspace, roots } = scope.place
  const started = await findStarted($, agentId)
  const own = started.kind === 'found' ? started.value : null
  const standing = own === null ? await look($, scope) : null
  const name = own?.work ?? (standing?.kind === 'holds' ? standing.held.work : null)
  if (name === null) return false
  const work = await readJson($, workFile(workFolder(roots, name)), asWork)
  if (work.kind !== 'found') return false
  const sessions = [work.value.sessions.find((one) => one.name === own?.session), findOpenSession(work.value)]
  const recorded = sessions.map((session) => session?.branch ?? null).filter((branch) => branch !== null)
  const isOn = (branch: string) => isIn($, workspace, commit, `refs/heads/${branch}`, 'no')
  let isAnyThere = false
  for (const branch of new Set(recorded)) {
    if (await isOn(branch)) return true
    isAnyThere ||= (await tipOf($, workspace, branch)) !== null
  }
  const current = isAnyThere ? null : await checkedOut($, workspace)
  return current !== null && (await isOn(current))
}

/** The reason of the lock on a tree the person said to keep. */
const keptLock = 'you told orchestra to keep it'

/** Whether the lock is the one of Claude Code's own that a killed agent left: it names the agent. */
const isLeftBehind = (lock: string, { agentId }: AgentTree): boolean =>
  `${lock} `.startsWith(`claude agent agent-${agentId} `)

/**
 * Locks the tree where it stands, since Claude Code's own clean-up else takes one that git names nothing in after some
 * weeks, with every file git ignores: it passes over a lock whose reason it did not write. A lock of anybody else stays.
 * It throws where the tree was not locked.
 */
export async function lockTree($: EngineInterface, workspace: string, tree: AgentTree): Promise<void> {
  const { path, entry } = await findTree($, workspace, tree)
  if (entry === undefined || !(await $.fs.exists(path))) return
  if (entry.lock !== null) {
    if (!isLeftBehind(entry.lock, tree)) return
    await ask($, workspace, ['worktree', 'unlock', entry.path])
  }
  await ask($, workspace, ['worktree', 'lock', '--reason', keptLock, entry.path])
}

/**
 * Refuses a tree whose commit git would drop without a word, one that stands on a branch nobody would look at, and one that
 * somebody locked, but for the lock a killed agent left and, where the work is given up, that of a tree that was kept. A
 * commit that the agent's order told it to read is no work of its own.
 */
async function judgeEntry(
  $: EngineInterface,
  scope: Scope,
  { head, branch, lock }: Listed,
  { tree, reason }: { readonly tree: AgentTree; readonly reason: Reason },
): Promise<void> {
  const isPassed = lock === null || isLeftBehind(lock, tree) || (lock === keptLock && reason === 'discarded')
  if (!isPassed) throw new Stays(treeReasons.locked(lock))
  if (branch === null) {
    const holders = ['for-each-ref', '--format=%(refname)', '--contains', head, 'refs/heads']
    const isHeld = (await ask($, scope.place.workspace, holders)) !== ''
    if (!isHeld && (await commitToRead($, scope, tree.agentId)) !== head) throw new Stays(treeReasons.onNoBranch(head))
  } else if (branch !== tree.branch && reason !== 'discarded') {
    throw new Stays(treeReasons.otherBranch(branch))
  }
}

/** The commit that the order of the agent of this id tells it to read, or `null`. */
async function commitToRead($: EngineInterface, scope: Scope, agentId: string): Promise<string | null> {
  const started = await findStarted($, agentId)
  if (started.kind !== 'found') return null
  const { work, name } = started.value
  const order = await readText($, briefFile(workFolder(scope.place.roots, work), name))
  return order.kind === 'found' ? (readFacts(order.value, name)?.commit ?? null) : null
}

/**
 * Refuses a tree with a change in no commit. What the set-up left is none. Nor is a file that is only missing once the
 * work has landed or was given up: a commit holds each deletion of the agent's by then, so a removal cut short took it. An
 * unused tree may lack it by the agent's own doing, so that one stays. It answers whether git named nothing beyond what
 * the set-up left.
 */
async function judgeChanges(
  $: EngineInterface,
  scope: Scope,
  tree: AgentTree,
  { reason, noteBegin }: Pick<Task, 'reason' | 'noteBegin'>,
): Promise<boolean> {
  const changed = await changedBeyondSetUp($, scope, tree)
  if (changed.length === 0) return true
  const missing = new Set((await readChanges($, tree.path)).filter(isOnlyMissing).map(pathOf))
  const beyond = changed.filter((path) => !missing.has(path))
  if (beyond.length === 0) {
    if (reason !== 'unused') return false
    noteBegin()
  }
  throw new Stays(treeReasons.changed(reason === 'unused' ? changed : beyond))
}

/**
 * Whether submodules are checked out in the tree. One that holds a change or a commit of its own is refused: the tree's
 * copy of a submodule's repository goes with the tree, also where the tree has recorded that commit.
 */
async function judgeSubmodules($: EngineInterface, tree: string, main: string): Promise<boolean> {
  if (!(await $.fs.exists(`${tree}/.gitmodules`))) return false
  // A "-" stands before one that is not checked out, and a space before one at the commit the tree records.
  const lines = (await ask($, tree, ['submodule', 'status', '--recursive']))
    .split('\n')
    .filter((line) => /^[^-]/.test(line))
  for (const line of lines) {
    const name = /^.\S+ (.*?)(?: \([^()]*\))?$/.exec(line)?.[1] ?? line
    const folder = `${tree}/${name}`
    const isKept =
      line.startsWith(' ') &&
      (await readChanges($, folder)).length === 0 &&
      (await isHeldElsewhere($, folder, `${main}/${name}`))
    if (!isKept) throw new Stays(treeReasons.submodule(name))
  }
  return lines.length > 0
}

/** Whether each commit of the submodule in `folder` is on a branch of its remote or in the main checkout's copy of it. */
async function isHeldElsewhere($: EngineInterface, folder: string, copy: string): Promise<boolean> {
  const all = ['--exclude=refs/tags/*', '--all', 'HEAD', '--not', '--remotes']
  const own = (await ask($, folder, ['rev-list', ...all])).split('\n').filter((line) => line !== '')
  if (own.length === 0) return true
  // Without a `.git` of its own git would answer for the main checkout.
  if (!(await $.fs.exists(`${copy}/.git`))) return false
  const found = await ask($, copy, ['cat-file', '--batch-check'], own.map((commit) => `${commit}\n`).join(''))
  return found.split('\n').filter((line) => line.includes(' commit ')).length === own.length
}

/** Refuses a tree whose agent runs. One whose record cannot be read counts as running. */
async function judgeAgent($: EngineInterface, scope: Scope, agentId: string): Promise<void> {
  const started = await findStarted($, agentId)
  const record =
    started.kind === 'found'
      ? await readJson($, recordFile(workFolder(scope.place.roots, started.value.work), started.value.name), asHelper)
      : started
  if (record.kind === 'unreadable') throw new Stays(treeReasons.unknownAgent(record.file.path))
  const isRunning =
    record.kind === 'found'
      ? await runs($, { ...record.value, agentId })
      : (await $.agent.list()).some(({ id, status }) => id === agentId && !hasEnded(status))
  if (isRunning) throw new Stays(treeReasons.runs)
}

/**
 * Each link in the tree, by its way from there, on Windows alone: there `git worktree remove` empties what a junction
 * leads to (docs/platform.md, D81), and a symbolic link it takes away itself on every system. The listing's `isLink`
 * tells one, and nothing behind it is looked at. It throws where a folder cannot be looked through.
 */
async function linksIn($: EngineInterface, tree: string): Promise<readonly string[]> {
  if ((await $.session.info()).platform !== 'windows') return []
  const links: string[] = []
  // Installed packages hold thousands of folders, and one after another they keep the person waiting for a minute.
  let folders: readonly string[] = ['']
  while (folders.length > 0) {
    const deeper: string[] = []
    await takeInGroups(folders, async (below) => {
      const folder = `${tree}/${below}`.replace(/\/$/, '')
      const listed = await reach($, folder, $.fs.list(folder))
      // One that is not there may be there for git, as with a path Claude Code cannot follow.
      if (listed.kind !== 'found') {
        throw new Stays(treeReasons.unlisted(folder, listed.kind === 'missing' ? null : listed.file.reason))
      }
      for (const { name, kind, isLink } of listed.value) {
        if (isLink) links.push(`${below}${name}`)
        else if (kind === 'dir') deeper.push(`${below}${name}/`)
      }
    })
    folders = deeper
  }
  return links
}

/** Those of them that git does not track, since it takes away itself what it tracks. It throws where git does not say. */
export async function untrackedLinks(
  $: EngineInterface,
  tree: string,
  hasSubmodules: boolean,
): Promise<readonly string[]> {
  const links = await linksIn($, tree)
  const inSubmodules = hasSubmodules ? ['--recurse-submodules'] : []
  const untracked: string[] = []
  for (let at = 0; at < links.length; at += pathsAtOnce) {
    const some = links.slice(at, at + pathsAtOnce)
    const answer = await ask($, tree, ['--literal-pathspecs', 'ls-files', '-z', ...inSubmodules, '--', ...some])
    const tracked = answer.split('\0')
    untracked.push(...some.filter((one) => !tracked.includes(one)).map((link) => `${tree}/${link}`))
  }
  return untracked
}

/**
 * Takes away the new files of the set-up, the staged ones among them, and puts back the tracked ones and those that are
 * only missing, so that git removes the tree unforced. It goes by what git still reports once the links are gone: on
 * Windows git names each file behind a junction, so the set-up's list can hold files of the main checkout. `isUnchanged` is
 * whether git has just named nothing beyond the set-up's and no link went since, which spares a look at a large tree.
 */
async function clearSetUp($: EngineInterface, scope: Scope, tree: AgentTree, isUnchanged: boolean): Promise<void> {
  const left = new Set((await leftBySetUp($, scope, tree.agentId)).files.map(({ path }) => path))
  if (isUnchanged && left.size === 0) return
  const status = await readChanges($, tree.path)
  for (const { code, path } of status) if (code === '??' && left.has(path)) await $.fs.remove(`${tree.path}/${path}`)
  const back = status.filter((line) => (line.code !== '??' && left.has(line.path)) || isOnlyMissing(line))
  if (back.length === 0) return
  const named = ['--pathspec-from-file=-', '--pathspec-file-nul']
  const stdin = back.map(({ path }) => `${path}\0`).join('')
  // `git checkout HEAD` would stop at a new file that the set-up staged, since `HEAD` lacks it.
  await ask(
    $,
    tree.path,
    ['--literal-pathspecs', 'restore', '--source=HEAD', '--staged', '--worktree', ...named],
    stdin,
  )
}

/**
 * Has git remove the tree. Once git has begun it takes the tree off its list whatever fails then: that gives git's words,
 * and an error before it began is thrown.
 */
async function removeListed(
  $: EngineInterface,
  workspace: string,
  entry: Listed,
  force: readonly string[],
): Promise<string | null> {
  if (entry.lock !== null && force.length < 2) await ask($, workspace, ['worktree', 'unlock', entry.path])
  const args = ['worktree', 'remove', ...force, entry.path]
  const refusal = refusalIn(await runGit($, workspace, args))
  if (refusal === null) return null
  if ((await listTrees($, workspace)).some((one) => one.path === entry.path)) throw new Error(refusal)
  return refusal
}

type Changed = Awaited<ReturnType<typeof readChanges>>[number]

const pathOf = ({ path }: Changed): string => path
/** Whether a tracked file is gone from the disk alone, as a removal that was cut short leaves it. */
export const isOnlyMissing = ({ code }: Changed): boolean => code === ' D'

/**
 * Git for what works on the files of a whole tree, which takes longer than the 30 seconds a call has by itself. On Windows,
 * unless it is set so, git opens no path of more than 260 signs, and a removal stops half way there.
 */
export function runGit(
  $: EngineInterface,
  folder: string,
  args: readonly string[],
  stdin?: string,
): Promise<GitResult | 'missing'> {
  const init = { timeoutMs: gitLimit, ...(stdin === undefined ? {} : { stdin }) }
  return git($, folder, ['-c', 'core.longpaths=true', ...args], init)
}

/** What git printed. Where it refused, its words are thrown. */
async function ask($: EngineInterface, folder: string, args: readonly string[], stdin?: string): Promise<string> {
  return printedBy(await runGit($, folder, args, stdin))
}

function printedBy(answer: GitResult | 'missing'): string {
  const refusal = refusalIn(answer)
  if (answer === 'missing' || refusal !== null) throw new Error(refusal ?? '')
  return answer.stdout
}

/** What git said where it refused, or `null` where it did as it was told. */
export function refusalIn(answer: GitResult | 'missing'): string | null {
  if (answer === 'missing') return treeSetupTexts.gitMissing
  const { exitCode, stdout, stderr } = answer
  return exitCode === 0 ? null : `${stdout}\n${stderr}`.trim()
}
