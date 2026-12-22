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
  const { tree, sessionTip, scope } = landing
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

  const open = await openMergeIn($, tree.path)
  // A merge of another commit than the session's is the agent's own work.
  const isOurs = open !== null && (await isIn($, workspace, open, sessionTip))
  const inTree = await clearMerge($, landing, tree.path, { open, isOurs, theirs: sessionTip })
  if (inTree.kind === 'stops') return inTree
  const why = await settleSteps($, landing)
  if (why !== null) return { kind: 'stops', text: why }
  return { kind: 'goes', said: [...inCheckout.said, ...inTree.said], commit: null }
}

/**
 * The landing that holds all of the agent's branch, where it stands. Git is asked, since a kill can leave out the log's
 * line; the log is asked where the branch is gone. It stops where an earlier landing of the branch was undone and the
 * branch does not hold that undo, since git takes the commits of that landing for merged and would leave them out.
 */
async function findLanded($: EngineInterface, landing: Landing, tip: string | null): Promise<Found> {
  const { scope, folder, agent, sessionTip } = landing
  const { workspace } = scope.place
  const lines = await readLines($, logFolder(folder), asLogLine)
  const logged = lines.items.flatMap((line) =>
    isOfKind(line, 'landed') && line.agent === agent.name ? [line.commit] : [],
  )
  // The last commit that both branches hold, which is the tip where nothing was added since.
  const shared = tip === null ? null : (await ask($, workspace, ['merge-base', tip, sessionTip])).trim()
  const brought = shared === null ? null : await mergeOf($, workspace, shared, sessionTip)
  const last = tip === null ? (logged.at(-1) ?? null) : shared === tip ? brought : null
  if (last !== null && (await undoOf($, workspace, last)) === null) return { kind: 'goes', said: [], commit: last }

  for (const earlier of new Set(brought === null ? logged : [brought, ...logged])) {
    const undo = await undoOf($, workspace, earlier)
    if (undo === null || (tip !== null && (await isIn($, workspace, undo, tip)))) continue
    return { kind: 'stops', text: landAgainTexts.undone(agent.name, earlier, undo) }
  }
  return { kind: 'goes', said: [], commit: null }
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

/** Takes back a last merge of this branch that did not come to its commit. One of the person's stays. */
async function clearCheckout($: EngineInterface, landing: Landing, tip: string): Promise<Phase> {
  const { workspace } = landing.scope.place
  const open = await openMergeIn($, workspace)
  const cleared = await clearMerge($, landing, workspace, { open, isOurs: open === tip, theirs: tip })
  if (cleared.kind === 'stops' || open !== null) return cleared
  const staged = await stagedIn($, workspace)
  const isLeft = landing.paths.length > 0 && landing.paths.every((path) => staged.includes(path))
  return isLeft ? { kind: 'stops', text: landAgainTexts.staged(workspace, staged) } : cleared
}

/**
 * Takes back the merge of `theirs` in this folder, where it stands open, or staged with no `MERGE_HEAD`, as a kill leaves
 * it while the hook `pre-merge-commit` runs.
 */
async function clearMerge(
  $: EngineInterface,
  landing: Landing,
  folder: string,
  { open, isOurs, theirs }: { readonly open: string | null; readonly isOurs: boolean; readonly theirs: string },
): Promise<Phase> {
  if (open !== null && !isOurs) return nothing
  if (open === null && ((await stagedIn($, folder)).length === 0 || !(await isStagedMerge($, folder, theirs)))) {
    return nothing
  }
  const command = open === null ? ['reset', '--merge'] : ['merge', '--abort']
  const { isBack, said } = await takeBack($, landing, folder, command)
  return isBack ? { kind: 'goes', said } : { kind: 'stops', text: said.join('\n\n') }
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

/** Each path that is staged in the folder. */
async function stagedIn($: EngineInterface, folder: string): Promise<readonly string[]> {
  const status = await ask($, folder, ['status', '--porcelain', '-z', '--no-renames'])
  return status
    .split('\0')
    .filter((line) => /^[MTAD]/.test(line))
    .map((line) => line.slice(3))
}
