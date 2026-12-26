// The branch of a session once its work is merged.
import type { EngineInterface } from 'claude-code'
import type { Session } from '../core/records.ts'
import type { Scope } from '../core/types.ts'
import { branchReasons, branchTexts } from '../text/merged-branch.ts'
import { sessionCutTexts } from '../text/session-cut.ts'
import { git, type GitResult, isIn } from './git.ts'
import { remoteName } from './remote.ts'
import { findBase, switchTo } from './session-cut.ts'
import { commitOf } from './tree-record.ts'

/**
 * A question to the remote or to GitHub. `begin` waits for it, so it has a time of its own, and nobody is there to type a
 * password: neither git (https://git-scm.com/docs/git#Documentation/git.txt-GITTERMINALPROMPT) nor its credential manager
 * (https://github.com/git-ecosystem/git-credential-manager/blob/main/docs/environment.md) nor `gh` (`gh help environment`)
 * asks for one.
 */
export const remotely = {
  timeoutMs: 5000,
  env: { GIT_TERMINAL_PROMPT: '0', GCM_INTERACTIVE: 'false', GH_PROMPT_DISABLED: '1' },
}

/**
 * A pull request: its last commit, its first hundred, which are all that `gh` gives, what became of it, and the commit its
 * merge made in the branch it went into, a squashed one too
 * (https://docs.github.com/en/rest/pulls/pulls#get-a-pull-request, "merge_commit_sha").
 */
export interface Pull {
  readonly head: string
  readonly commits: readonly string[]
  readonly state: 'OPEN' | 'CLOSED' | 'MERGED'
  readonly merge: string | null
}

/** The calls that have fetched the base, so that what is remembered of the remote's is no older than they are. */
const fetching = new WeakSet<Scope>()

export function noteFetched(scope: Scope): void {
  fetching.add(scope)
}

/**
 * Deletes the session's own branch where nothing on it can be lost, and gives what is to be said: that it went, why it
 * stays, or that the checkout moved. On the remote it goes once its pull request is merged, and on this computer once the
 * session has ended too. A branch that `open` did not make is left alone. `isStart` has it say too how the work gets in.
 */
export async function settleBranch(
  $: EngineInterface,
  scope: Scope,
  { branch, base, end, isBranchOurs }: Session,
  isStart = false,
): Promise<string | null> {
  // `open` records the two names together.
  if (isBranchOurs !== true || branch === null || base === null) return null
  const folder = scope.place.workspace
  const remote = await remoteName($, folder)
  const findTip = () => commitOf($, folder, `refs/heads/${branch}`)
  // Where nothing of it is left the host is not asked: every ended session comes by here at each `begin`.
  const isHere = end !== null && (await findTip()) !== null
  const isTracked = remote !== null && (await commitOf($, folder, `refs/remotes/${remote}/${branch}`)) !== null
  if (!isHere && !isTracked) return null
  const pull = remote === null ? null : await askPull($, folder, branch)
  let there: Settled = { isGone: false, said: null }
  if (remote !== null && pull?.state === 'MERGED') {
    scope.signal.throwIfAborted()
    there = await settleThere($, folder, { remote, branch, head: pull.head })
  }
  // Read anew, since somebody may have added a commit while the host was asked.
  const tip = isHere ? await findTip() : null
  if (tip === null) return there.said
  scope.signal.throwIfAborted()
  const isFetched = fetching.has(scope)
  const standing = { branch, base: await standIn($, scope, base, remote), tip, pull, remote, isFetched, isStart }
  const here = await settleHere($, folder, standing, there.isGone)
  // Where it went from both places one sentence says so.
  return [there.isGone && here.isGone ? null : there.said, here.said].filter((one) => one !== null).join('\n')
}

/** Whether the branch went from one of the two places, and what is to be said of it. */
interface Settled {
  readonly isGone: boolean
  readonly said: string | null
}

/** The recorded base, or the project's own where it was an earlier session's branch, which is gone here and on the remote. */
async function standIn($: EngineInterface, scope: Scope, base: string, remote: string | null): Promise<string> {
  const { workspace } = scope.place
  for (const ref of refsOf(base, remote)) if ((await commitOf($, workspace, ref)) !== null) return base
  return (await findBase($, scope, null, null))?.name ?? base
}

/** Deletes the branch of a merged pull request on the remote, and says so or why it stays there. */
async function settleThere(
  $: EngineInterface,
  folder: string,
  { remote, branch, head }: { readonly remote: string; readonly branch: string; readonly head: string },
): Promise<Settled> {
  const stays = (said: string | null): Settled => ({ isGone: false, said })
  // The whole name, since a short one also finds each longer one that ends with it.
  const listed = await answerOf(git($, folder, ['ls-remote', '--heads', remote, `refs/heads/${branch}`], remotely))
  if (listed?.exitCode !== 0) return stays(branchTexts.refusedThere(branch, remote, listed?.stderr ?? null))
  const tip = firstLine(listed)?.split('\t')[0]
  if (tip === undefined) {
    // The host deleted it. What this repository remembers of it goes where it is that commit, or each `begin` would ask again.
    await git($, folder, ['update-ref', '-d', `refs/remotes/${remote}/${branch}`, head])
    return stays(null)
  }
  if (tip !== head) return stays(branchTexts.staysThere(branch, remote))
  const pushed = await answerOf(git($, folder, ['push', remote, '--delete', branch], remotely))
  return pushed?.exitCode === 0
    ? { isGone: true, said: branchTexts.deleted(branch, [branchTexts.there(remote)]) }
    : stays(branchTexts.refusedThere(branch, remote, pushed?.stderr ?? null))
}

interface Here {
  readonly branch: string
  readonly base: string
  readonly tip: string
  readonly pull: Pull | null
  readonly remote: string | null
  readonly isFetched: boolean
  readonly isStart: boolean
}

/** Deletes the branch of an ended session on this computer, and says so or why it stays. */
async function settleHere(
  $: EngineInterface,
  folder: string,
  { branch, base, tip, pull, remote, isFetched, isStart }: Here,
  isGoneThere: boolean,
): Promise<Settled> {
  const left = (said: string): Settled => ({ isGone: false, said })
  const stays = (reason: string): Settled => left(branchTexts.stays(branch, reason))
  if (pull === null) {
    if (!(await isInBase($, folder, tip, base, remote))) {
      const said = branchTexts.stays(branch, branchReasons.notInBase(base))
      return left(isStart ? `${said} ${branchTexts.toMerge(base)}` : said)
    }
  } else if (pull.state !== 'MERGED') return stays(branchReasons.notMerged)
  else if (!isOf(pull, tip)) return stays(branchReasons.otherCommit)
  const isOnIt = (await checkedOut($, folder)) === branch
  let held: string | null = null
  if (isOnIt) {
    if (await hasChanges($, folder)) return stays(branchReasons.hasChanges)
    const switched = await switchTo($, folder, [base])
    if (switched.kind === 'refused') {
      return left(`${branchTexts.refused(branch, switched.words)}\n\n${sessionCutTexts.spareFiles}`)
    }
    if (switched.kind === 'partly') held = sessionCutTexts.filesHeld(switched.words)
  }
  const heldToo = ({ isGone, said }: Settled): Settled => ({
    isGone,
    said: held === null ? said : `${said ?? ''}\n\n${held}`,
  })
  if ((await commitOf($, folder, `refs/heads/${branch}`)) !== tip) return heldToo(stays(branchReasons.otherCommit))
  // The plain `-d` refuses a branch that was merged as one squashed commit.
  const refusal = await refusalOf(git($, folder, ['branch', '-D', branch]))
  if (refusal !== null) return heldToo(left(branchTexts.refused(branch, refusal)))
  const places = [...(isGoneThere && remote !== null ? [branchTexts.there(remote)] : []), branchTexts.here]
  if (!isOnIt) return heldToo({ isGone: true, said: branchTexts.deleted(branch, places) })
  const lacks = await findLack($, folder, { base, tip, remote, isFetched })
  const moved = branchTexts.moved(branch, base, lacks === 'pull', places)
  return heldToo({ isGone: true, said: lacks === 'next session' ? `${moved} ${branchTexts.comesLater}` : moved })
}

/**
 * How what was merged on the host comes into the base that is checked out now: with the next session that builds, which
 * brings up a base that is level or only behind, or by the person's own pull alone. `null` where nothing is missing.
 * Without a fetch in this call nothing is known of a merge there, and the remote's branch may only look level.
 */
async function findLack(
  $: EngineInterface,
  folder: string,
  { base, tip, remote, isFetched }: Pick<Here, 'base' | 'tip' | 'remote' | 'isFetched'>,
): Promise<'next session' | 'pull' | null> {
  const own = `refs/heads/${base}`
  if (remote === null || (await isIn($, folder, tip, own, 'no'))) return null
  const there = `refs/remotes/${remote}/${base}`
  if (isFetched && (await isIn($, folder, there, own, 'no'))) return null
  return (await isIn($, folder, own, there, 'no')) ? 'next session' : 'pull'
}

/** Whether the pull request holds this commit. The host can add one behind it, as by "Update branch". */
export const isOf = ({ head, commits }: Pull, commit: string): boolean => commit === head || commits.includes(commit)

/** The refs a branch of this name can stand at: the one here and the remote's as last fetched. */
const refsOf = (name: string, remote: string | null): readonly string[] => [
  `refs/heads/${name}`,
  ...(remote === null ? [] : [`refs/remotes/${remote}/${name}`]),
]

/** What git said where it refused, or `null` where it did as it was told. */
async function refusalOf(call: Promise<GitResult | 'missing'>): Promise<string | null> {
  const answer = await call
  if (answer === 'missing') return answer
  return answer.exitCode === 0 ? null : answer.stderr
}

/** The branch checked out in the folder, or `null` where none is. */
export async function checkedOut($: EngineInterface, folder: string): Promise<string | null> {
  return firstLine(await git($, folder, ['branch', '--show-current']))
}

/** Whether the folder holds a change that is in no commit, a new file among them. Where git does not say, it does. */
export async function hasChanges($: EngineInterface, folder: string): Promise<boolean> {
  const answer = await git($, folder, ['status', '--porcelain', '-z', '-uall'])
  return answer === 'missing' || answer.exitCode !== 0 || answer.stdout !== ''
}

/** Whether the base holds this commit, here or as the remote's was last fetched. */
export async function isInBase(
  $: EngineInterface,
  folder: string,
  tip: string,
  base: string,
  remote: string | null,
): Promise<boolean> {
  for (const ref of refsOf(base, remote)) {
    if (await isIn($, folder, tip, ref, 'no')) return true
  }
  return false
}

/** The branch's pull request, or `null` where there is none and where none can be asked for, as without `gh`. */
export async function askPull($: EngineInterface, folder: string, branch: string): Promise<Pull | null> {
  const question = ['gh', 'pr', 'view', branch, '--json', 'state,headRefOid,commits,mergeCommit']
  const answer = await answerOf($.process.run(question, { cwd: folder, ...remotely }))
  if (answer?.exitCode !== 0) return null
  const { state, headRefOid, commits, mergeCommit } = JSON.parse(answer.stdout) as {
    readonly state: Pull['state']
    readonly headRefOid: string
    readonly commits: readonly { readonly oid: string }[]
    readonly mergeCommit: { readonly oid: string } | null
  }
  return { head: headRefOid, commits: commits.map(({ oid }) => oid), state, merge: mergeCommit?.oid ?? null }
}

/** What the program answered, or `null` where it could not be started or did not come back in its time. */
export const answerOf = (call: Promise<GitResult | 'missing'>): Promise<GitResult | null> =>
  call.then(
    (answer) => (answer === 'missing' ? null : answer),
    () => null,
  )

const firstLine = (answer: GitResult | 'missing'): string | null => {
  if (answer === 'missing' || answer.exitCode !== 0) return null
  return answer.stdout.split('\n')[0]?.trim() || null
}
