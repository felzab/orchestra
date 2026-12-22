// A landing that a crash or a stop cut short.
import type { EngineInterface } from 'claude-code'
import type { Landing } from '../core/landing.ts'
import { logFolder } from '../core/paths.ts'
import { asHelper, asLogLine, isOfKind } from '../core/records.ts'
import type { Phase } from '../core/types.ts'
import { landAgainTexts } from '../text/land-again.ts'
import { recordFile } from './agents.ts'
import { git } from './git.ts'
import { isStagedMerge, takeBack } from './merge.ts'
import { undoOf } from './revert.ts'
import { changeJson, readLines } from './store.ts'
import { changedBeyondSetUp } from './tree-setup.ts'
import { endUnwritten } from './work.ts'

type Found = Phase<{ readonly commit: string | null }>

const nothing: Phase = { kind: 'goes', said: [] }

/** Clears what an earlier call left open, and gives its commit where that call had merged already. */
export async function findOpenLanding($: EngineInterface, landing: Landing): Promise<Found> {
  const { tree, scope } = landing
  const { workspace } = scope.place
  const tip = await commitAt($, workspace, `refs/heads/${tree.branch}`)
  const landed = await findLanded($, landing, tip)
  if (landed.kind === 'stops') return landed
  if (landed.commit !== null) {
    // Git runs the hook `post-merge` behind its commit and calls the merge open until then. An abort would throw away
    // what was staged since, so git is told to forget the merge and leave every file.
    if (tip !== null && (await openMergeIn($, workspace)) === tip) await ask($, workspace, ['merge', '--quit'])
    return landed
  }
  const inCheckout = tip === null ? nothing : await clearCheckout($, landing, tip)
  if (inCheckout.kind === 'stops') return inCheckout
  // Without a `.git` of its own git would answer in the tree's folder for the checkout around it.
  if (!(await $.fs.exists(`${tree.path}/.git`))) return { ...inCheckout, commit: null }

  const inTree = await clearTree($, landing)
  // A file that was taken back is named however the call ends.
  if (inTree.kind === 'stops') return stop([...inCheckout.said, inTree.text])
  const said = [...inCheckout.said, ...inTree.said]
  const why = await settleSteps($, landing)
  return why === null ? { kind: 'goes', said, commit: null } : stop([...said, why])
}

const stop = (texts: readonly string[]): Phase<never> => ({ kind: 'stops', text: texts.join('\n\n') })

/**
 * The landing that holds all of the agent's branch, where it stands. Git is asked, since a kill can leave out the log's
 * line; the log is asked where the branch is gone. It stops where an earlier landing of the branch was undone and still
 * stands in the branch, since git takes the commits of that landing for merged and would leave them out.
 */
async function findLanded($: EngineInterface, landing: Landing, tip: string | null): Promise<Found> {
  const { scope, folder, agent, sessionTip } = landing
  const { workspace } = scope.place
  const lines = await readLines($, logFolder(folder), asLogLine)
  const logged = lines.items.flatMap((line) =>
    isOfKind(line, 'landed') && line.agent === agent.name ? [line.commit] : [],
  )
  logged.reverse()
  // The last commit that both branches hold, which is the tip where nothing was added since.
  const shared = tip === null ? null : (await ask($, workspace, ['merge-base', tip, sessionTip])).trim()
  const brought = shared === null ? null : await mergeOf($, workspace, shared, sessionTip)
  const last = tip === null ? (logged[0] ?? null) : shared === tip ? brought : null
  if (tip === null && last !== null && !(await isIn($, workspace, last, sessionTip))) {
    return stop([landAgainTexts.notHeld(agent.name, last)])
  }
  if (last !== null && (await undoOf($, workspace, last)) === null) return { kind: 'goes', said: [], commit: last }

  for (const earlier of new Set(brought === null ? logged : [brought, ...logged])) {
    const undo = await undoOf($, workspace, earlier)
    if (undo === null || (tip !== null && (await undoOf($, workspace, earlier, tip)) !== null)) continue
    return stop([landAgainTexts.undone(agent.name, earlier, undo)])
  }
  return { kind: 'goes', said: [], commit: null }
}

/**
 * The merge that brought this commit onto the session's branch, by whichever agent's landing, or `null` where it was made
 * there itself, as the commit is at which a tree began whose agent committed nothing.
 */
async function mergeOf($: EngineInterface, folder: string, commit: string, sessionTip: string): Promise<string | null> {
  const range = `${commit}..${sessionTip}`
  // Else git prints what gpg says among the commits, where the person has set `log.showSignature`.
  const args = ['--no-show-signature', '--first-parent', '--merges', '--format=%H %P', range]
  const listed = await ask($, folder, ['log', ...args])
  const merges = listed.split('\n').filter((line) => line !== '')
  for (const line of merges.reverse()) {
    const [merge = '', before = '', theirs = ''] = line.split(' ')
    if (await isIn($, folder, commit, before)) return null
    if (await isIn($, folder, commit, theirs)) return merge
  }
  return null
}

/**
 * Takes back a last merge of this branch that did not come to its commit, or stops where something of a person's stands
 * with it. A merge of another commit is the person's and stays, as does a change they staged.
 */
async function clearCheckout($: EngineInterface, landing: Landing, tip: string): Promise<Phase> {
  const { workspace } = landing.scope.place
  const open = await openMergeIn($, workspace)
  const status = await stagedIn($, workspace)
  if (open === null ? status.length === 0 : open !== tip) return nothing
  if (await isWhole($, workspace, tip, status)) return takeAway($, landing, workspace, open)

  const staged = status.map(({ path }) => path)
  const base = (await ask($, workspace, ['merge-base', 'HEAD', tip])).trim()
  const own = await changedPaths($, workspace, base, tip)
  if (open === null && !(own.length > 0 && own.every((path) => staged.includes(path)))) return nothing
  const beside = staged.filter((path) => !own.includes(path))
  const unlike = new Set([...(await changedPaths($, workspace, tip)), ...status.filter(isHalf).map(({ path }) => path)])
  const changed = own.filter((path) => unlike.has(path))
  // A git older than 2.38 cannot tell what a merge gives, so there the paths alone say that nothing else is staged.
  if (beside.length + changed.length === 0) return takeAway($, landing, workspace, open)
  return stop([landAgainTexts.staged(workspace, landing.tree.branch, beside, changed)])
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
  if (!(await isWhole($, tree.path, open ?? sessionTip, status))) return nothing
  return takeAway($, landing, tree.path, open)
}

/** Whether index and disk hold what merging `theirs` gives and nothing else is staged, so that no work goes with it. */
async function isWhole(
  $: EngineInterface,
  folder: string,
  theirs: string,
  staged: readonly StatusLine[],
): Promise<boolean> {
  return !staged.some(isHalf) && (await isStagedMerge($, folder, theirs))
}

/** Takes back the merge in this folder. A kill in the hook `pre-merge-commit` leaves it staged with no `MERGE_HEAD`. */
async function takeAway($: EngineInterface, landing: Landing, folder: string, open: string | null): Promise<Phase> {
  const command = open === null ? ['reset', '--merge'] : ['merge', '--abort']
  const { isBack, said } = await takeBack($, landing, folder, command)
  return isBack ? { kind: 'goes', said } : stop(said)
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

/** Each path that differs between two commits, or between one and the disk. */
async function changedPaths(
  $: EngineInterface,
  folder: string,
  ...commits: readonly string[]
): Promise<readonly string[]> {
  const listed = await ask($, folder, ['diff', '--name-only', '--no-renames', '-z', ...commits])
  return listed.split('\0').filter((path) => path !== '')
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
