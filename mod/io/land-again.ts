// A landing that a crash or a stop cut short.
import type { EngineInterface } from 'claude-code'
import type { Landing } from '../core/landing.ts'
import { agentsFolder, logFolder } from '../core/paths.ts'
import { asHelper, asLogLine, isOfKind } from '../core/records.ts'
import type { Phase } from '../core/types.ts'
import { landAgainTexts } from '../text/land-again.ts'
import { recordFile } from './agents.ts'
import { git } from './git.ts'
import { branchAt } from './landing-bars.ts'
import { goBack, takeBack } from './merge.ts'
import { undoOf } from './revert.ts'
import { changeJson, readEntries, readLines } from './store.ts'
import { changedBeyondSetUp } from './tree-setup.ts'
import { endUnwritten } from './work.ts'

type Found = Phase<{ readonly commit: string | null }>

const nothing: Phase = { kind: 'goes', said: [] }

/** Where the agent's branch stands. Both are `null` where it is gone. */
export interface BranchTip {
  /** Its last commit. */
  readonly tip: string | null
  /** The last commit that it and the session's branch both hold, which is its own last where nothing was added since. */
  readonly shared: string | null
}

/** Clears what an earlier call left open, and gives its commit where that call had merged already. */
export async function findOpenLanding($: EngineInterface, landing: Landing, stand: BranchTip): Promise<Found> {
  const { tree } = landing
  const { tip } = stand
  const landed = await findLanded($, landing, stand)
  if (landed.kind === 'stops') return landed
  if (landed.commit !== null) return landed
  // Without a `.git` of its own git would answer in the tree's folder for the checkout around it.
  if (!(await $.fs.exists(`${tree.path}/.git`))) return { kind: 'goes', said: [], commit: null }

  const onBranch = tip === null ? nothing : await bringBack($, landing, tip)
  if (onBranch.kind === 'stops') return onBranch
  const inTree = await clearTree($, landing)
  // A file that was taken back is named however the call ends.
  if (inTree.kind === 'stops') return stop([...onBranch.said, inTree.text])
  const said = [...onBranch.said, ...inTree.said]
  const why = await settleSteps($, landing)
  return why === null ? { kind: 'goes', said, commit: null } : stop([...said, why])
}

const stop = (texts: readonly string[]): Phase<never> => ({ kind: 'stops', text: texts.join('\n\n') })

/**
 * The landing that holds all of the agent's branch, where it stands. Git is asked, since a kill can leave out the log's
 * line; where the branch is gone the log is asked. It stops where an earlier landing of the
 * branch was undone and still stands in the branch, since git takes the commits of that landing for merged and would leave
 * them out.
 */
async function findLanded($: EngineInterface, landing: Landing, { tip, shared }: BranchTip): Promise<Found> {
  const { scope, folder, agent, sessionBranch, sessionTip } = landing
  const { workspace } = scope.place
  const lines = await readLines($, logFolder(folder), asLogLine)
  const landingsOf = (names: ReadonlySet<string>): readonly string[] =>
    lines.items.flatMap((line) => (isOfKind(line, 'landed') && names.has(line.agent) ? [line.commit] : [])).reverse()
  const own = landingsOf(new Set([agent.name]))
  // The landing of a successor takes the branch away too, once it holds all of it, and logs the successor's name alone.
  const logged = tip === null && own.length === 0 ? landingsOf(await followersOf($, folder, agent.name)) : own
  const brought = shared === null ? null : await mergeOf($, workspace, shared, sessionTip)
  const last = tip === null ? (logged[0] ?? null) : shared === tip ? brought : null
  if (tip === null && last !== null && !(await isIn($, workspace, last, sessionTip))) {
    return stop([landAgainTexts.notHeld(agent.name, last, sessionBranch)])
  }
  if (last !== null && (await undoOf($, workspace, last)) === null) return { kind: 'goes', said: [], commit: last }

  for (const earlier of new Set(brought === null ? logged : [brought, ...logged])) {
    const undo = await undoOf($, workspace, earlier)
    if (undo === null || (tip !== null && (await undoOf($, workspace, earlier, tip)) !== null)) continue
    return stop([landAgainTexts.undone(agent.name, earlier, undo)])
  }
  return { kind: 'goes', said: [], commit: null }
}

/** The agents that took this one's work up, each from the one before, as their records name them. */
async function followersOf($: EngineInterface, folder: string, name: string): Promise<ReadonlySet<string>> {
  const { items } = await readEntries($, agentsFolder(folder), asHelper)
  const found = new Set([name])
  // One that is added here is visited too.
  for (const one of found) {
    for (const { value } of items) if (value.succeeds === one) found.add(value.name)
  }
  return found
}

/**
 * The merge that brought this commit onto the session's branch, by whichever agent's landing, or `null` where it was made
 * there itself, as the commit is at which a tree began whose agent committed nothing.
 */
async function mergeOf($: EngineInterface, folder: string, commit: string, sessionTip: string): Promise<string | null> {
  const range = `${commit}..${sessionTip}`
  const listed = await ask($, folder, ['log', '--first-parent', '--merges', '--format=%H %P', range])
  const merges = listed.split('\n').filter((line) => line !== '')
  for (const line of merges.reverse()) {
    const [merge = '', before = '', theirs = ''] = line.split(' ')
    if (await isIn($, folder, commit, before)) return null
    if (await isIn($, folder, commit, theirs)) return merge
  }
  return null
}

/**
 * Brings the tree back onto its branch where a kill left it as the last merge has it: on a commit of the session's branch,
 * or on the landing's, which the checkout never followed to. On any other commit the agent stands by its own doing.
 */
async function bringBack($: EngineInterface, landing: Landing, tip: string): Promise<Phase> {
  const { tree, sessionTip } = landing
  const at = await branchAt($, tree.path)
  if (at.kind === 'stops' || at.branch !== null) return nothing
  const [head = '', first = '', second] = (await ask($, tree.path, ['log', '-1', '--format=%H %P'])).trim().split(' ')
  if (!(await isIn($, tree.path, second === tip ? first : head, sessionTip))) return nothing
  // Git switches back by itself beside a merge that is staged or made, and refuses beside an open one. It refuses too over
  // a file that an agent wrote anew, which went on here after the kill, and force would write over that.
  const isOpen = (await openMergeIn($, tree.path)) === tip
  const { isBack, said } = await goBack($, landing, isOpen)
  return isBack ? { kind: 'goes', said } : stop(said)
}

/**
 * Takes back a merge of the session's branch that a kill left in the agent's tree. Any other state is the agent's work, as
 * a conflict it was told to settle, and `land` names it as uncommitted.
 */
async function clearTree($: EngineInterface, landing: Landing): Promise<Phase> {
  const { tree, sessionTip } = landing
  const open = await openMergeIn($, tree.path)
  const status = await stagedIn($, tree.path)
  if (open === null ? status.length === 0 : !(await isIn($, tree.path, open, sessionTip))) return nothing
  // Index and disk hold what the merge gives and nothing else is staged, so that no work goes with it.
  if (status.some(isHalf) || !(await isStagedMerge($, tree.path, open ?? sessionTip))) return nothing
  // A kill in the hook `pre-merge-commit` leaves it staged with no `MERGE_HEAD`.
  const { isBack, said } = await takeBack($, landing, open === null ? ['reset', '--merge'] : ['merge', '--abort'])
  return isBack ? { kind: 'goes', said } : stop(said)
}

/** Whether what is staged is exactly what merging `theirs` into `HEAD` gives. A git older than 2.38 cannot say it: no. */
async function isStagedMerge($: EngineInterface, folder: string, theirs: string): Promise<boolean> {
  const staged = await git($, folder, ['write-tree'])
  const merged = await git($, folder, ['merge-tree', '--write-tree', 'HEAD', theirs])
  if (staged === 'missing' || merged === 'missing' || staged.exitCode !== 0 || merged.exitCode !== 0) return false
  return merged.stdout.split('\n')[0] === staged.stdout.trim()
}

/** Why the landing stops over what a step left in the tree, or `null`. In a clean tree the mark of the steps goes. */
async function settleSteps($: EngineInterface, { scope, folder, agent, tree }: Landing): Promise<string | null> {
  const { stepsBegan, lastEventAt = null } = agent
  if (stepsBegan === undefined) return null
  const left = await changedBeyondSetUp($, scope, tree)
  if (left.length > 0) {
    // What stands there after a turn of the agent's may be the agent's, so `land` names it without a word on clearing it.
    const hadTurn = lastEventAt !== null && Date.parse(lastEventAt) > Date.parse(stepsBegan)
    return hadTurn ? null : landAgainTexts.stepLeft(tree.path, left)
  }
  const written = await changeJson($, scope, recordFile(folder, agent.name), asHelper, (old) =>
    old === null ? null : { stepsBegan: undefined },
  )
  return endUnwritten(written)?.text ?? null
}

// What is asked of git

/** What git prints. That it fails is a fault here, since each question has an answer. */
async function ask($: EngineInterface, folder: string, args: readonly string[]): Promise<string> {
  const answer = await git($, folder, args)
  if (answer === 'missing') throw new Error('git could not be started')
  if (answer.exitCode !== 0) throw new Error(`git ${args.join(' ')}: ${answer.stderr.trim()}`)
  return answer.stdout
}

/** The commit a name stands for, or `null` where there is no such name. */
async function commitAt($: EngineInterface, folder: string, name: string): Promise<string | null> {
  const answer = await git($, folder, ['rev-parse', '--verify', '--quiet', name])
  if (answer === 'missing') throw new Error('git could not be started')
  if (answer.exitCode > 1) throw new Error(`git rev-parse ${name}: ${answer.stderr.trim()}`)
  return answer.exitCode === 0 ? answer.stdout.trim() : null
}

/** The commit whose merge stands open in the folder, or `null`. */
function openMergeIn($: EngineInterface, folder: string): Promise<string | null> {
  return commitAt($, folder, 'MERGE_HEAD')
}

/** Whether `commit` is `other` or lies before it. */
async function isIn($: EngineInterface, folder: string, commit: string, other: string): Promise<boolean> {
  const answer = await git($, folder, ['merge-base', '--is-ancestor', commit, other])
  if (answer === 'missing') throw new Error('git could not be started')
  if (answer.exitCode > 1) throw new Error(`git merge-base: ${answer.stderr.trim()}`)
  return answer.exitCode === 0
}

/** A line of `git status`: its two letters and its path. */
interface StatusLine {
  readonly code: string
  readonly path: string
}

/** Whether the disk holds something else than what is staged. */
const isHalf = ({ code }: StatusLine): boolean => !code.endsWith(' ')

/** Each path that is staged in the folder or in conflict there. */
async function stagedIn($: EngineInterface, folder: string): Promise<readonly StatusLine[]> {
  const status = await ask($, folder, ['status', '--porcelain', '-z', '--no-renames'])
  return status
    .split('\0')
    .filter((line) => /^[MTADU]/.test(line))
    .map((line) => ({ code: line.slice(0, 2), path: line.slice(3) }))
}
