// The branch of a session once its work is merged.
import type { EngineInterface } from 'claude-code'
import { workFile, workFolder } from '../core/paths.ts'
import { asWork, type Session } from '../core/records.ts'
import type { Scope } from '../core/types.ts'
import { branchReasons, branchTexts } from '../text/merged-branch.ts'
import { git, type GitResult } from './git.ts'
import { readJson } from './store.ts'

/**
 * A question to the remote or to GitHub. `begin` waits for it, so it has a time of its own, and nobody is there to type a
 * password: neither git (https://git-scm.com/docs/git#Documentation/git.txt-GITTERMINALPROMPT) nor its credential manager
 * (https://github.com/git-ecosystem/git-credential-manager/blob/main/docs/environment.md) nor `gh` (`gh help environment`)
 * asks for one.
 */
const remotely = {
  timeoutMs: 5000,
  env: { GIT_TERMINAL_PROMPT: '0', GCM_INTERACTIVE: 'false', GH_PROMPT_DISABLED: '1' },
}

/** A pull request: its last commit, and whether it is merged. */
interface Pull {
  readonly head: string
  readonly isMerged: boolean
}

/**
 * Deletes the session's own branch where nothing on it can be lost, and gives the sentence on one that stays. On the
 * remote it goes once its pull request is merged, and on this computer once the session has ended too. A branch that
 * `open` did not make is left alone.
 */
export async function settleBranch(
  $: EngineInterface,
  scope: Scope,
  { work, name }: { readonly work: string; readonly name: string },
): Promise<string | null> {
  const found = await readJson($, workFile(workFolder(scope.place.roots, work)), asWork)
  const session = found.kind === 'found' ? found.value.sessions.find((one) => one.name === name) : undefined
  if (session?.isBranchOurs !== true || session.branch === null) return null
  const { branch, end } = session
  const folder = scope.place.workspace
  const remote = await remoteName($, folder)
  const here = end === null ? null : await tipOf($, folder, `refs/heads/${branch}`)
  const tracked = remote === null ? null : await tipOf($, folder, `refs/remotes/${remote}/${branch}`)
  // Nothing of it is left, so the host is not asked: every ended session comes by here at each `begin`.
  if (here === null && tracked === null) return null
  const pull = remote === null ? null : await askPull($, folder, branch)
  const said: (string | null)[] = []
  if (remote !== null && pull?.isMerged === true) {
    scope.signal.throwIfAborted()
    said.push(await settleThere($, folder, { remote, branch, head: pull.head, isTracked: tracked !== null }))
  }
  if (here !== null) {
    scope.signal.throwIfAborted()
    const reason = await settleHere($, folder, { branch, base: session.base, tip: here, pull, remote })
    said.push(reason === null ? null : branchTexts.stays(branch, reason))
  }
  const sentences = said.filter((one) => one !== null)
  return sentences.length === 0 ? null : sentences.join(' ')
}

/** Deletes the branch of a merged pull request on the remote. */
async function settleThere(
  $: EngineInterface,
  folder: string,
  {
    remote,
    branch,
    head,
    isTracked,
  }: { readonly remote: string; readonly branch: string; readonly head: string; readonly isTracked: boolean },
): Promise<string | null> {
  // The whole name, since a short one also finds each longer one that ends with it.
  const listed = await answerOf(git($, folder, ['ls-remote', '--heads', remote, `refs/heads/${branch}`], remotely))
  if (listed?.exitCode !== 0) return null
  const tip = firstLine(listed)?.split('\t')[0]
  if (tip === undefined) {
    // The host deleted it. What this repository remembers of it goes where it is that commit, or each `begin` would ask again.
    if (isTracked) await git($, folder, ['update-ref', '-d', `refs/remotes/${remote}/${branch}`, head])
    return null
  }
  if (tip !== head) return branchTexts.addedLater(branch, remote)
  const pushed = await answerOf(git($, folder, ['push', remote, '--delete', branch], remotely))
  return pushed === null || pushed.exitCode === 0 ? null : branchTexts.staysThere(branch, remote, pushed.stderr)
}

/** Deletes the branch of an ended session on this computer, or gives the reason why it stays. */
async function settleHere(
  $: EngineInterface,
  folder: string,
  {
    branch,
    base,
    tip,
    pull,
    remote,
  }: Pick<Session, 'base'> & {
    readonly branch: string
    readonly tip: string
    readonly pull: Pull | null
    readonly remote: string | null
  },
): Promise<string | null> {
  if (pull === null) {
    if (base === null || !(await isInBase($, folder, tip, base, remote))) return branchReasons.notInBase(base)
  } else if (!pull.isMerged) return branchReasons.notMerged
  else if (tip !== pull.head) return branchReasons.otherCommit
  if ((await checkedOut($, folder)) === branch) {
    if (base === null) return branchReasons.noBase
    if (await hasChanges($, folder)) return branchReasons.hasChanges
    const moved = await git($, folder, ['switch', '--no-overwrite-ignore', base])
    if (moved === 'missing' || moved.exitCode !== 0) return refusedBy(moved)
  }
  // The plain `-d` refuses a branch that was merged as one squashed commit.
  const deleted = await git($, folder, ['branch', '-D', branch])
  return deleted === 'missing' || deleted.exitCode !== 0 ? refusedBy(deleted) : null
}

const refusedBy = (answer: GitResult | 'missing'): string =>
  branchReasons.gitRefused(answer === 'missing' ? answer : answer.stderr)

/** The branch checked out in the folder, or `null` where none is. */
export async function checkedOut($: EngineInterface, folder: string): Promise<string | null> {
  return firstLine(await git($, folder, ['branch', '--show-current']))
}

/** Whether the folder holds a change that is in no commit, a new file among them. Where git does not say, it does. */
export async function hasChanges($: EngineInterface, folder: string): Promise<boolean> {
  const answer = await git($, folder, ['status', '--porcelain', '-z', '-uall'])
  return answer === 'missing' || answer.exitCode !== 0 || answer.stdout !== ''
}

/** `origin`, else the only remote, else `null`. */
async function remoteName($: EngineInterface, folder: string): Promise<string | null> {
  const listed = await git($, folder, ['remote'])
  const names = listed === 'missing' ? [] : listed.stdout.split('\n').filter((one) => one !== '')
  return names.includes('origin') ? 'origin' : names.length === 1 ? (names[0] ?? null) : null
}

async function tipOf($: EngineInterface, folder: string, ref: string): Promise<string | null> {
  return firstLine(await git($, folder, ['rev-parse', '--verify', '--quiet', ref]))
}

/** Whether the base holds this commit, here or as the remote's was last fetched. */
async function isInBase(
  $: EngineInterface,
  folder: string,
  tip: string,
  base: string,
  remote: string | null,
): Promise<boolean> {
  for (const ref of [`refs/heads/${base}`, ...(remote === null ? [] : [`refs/remotes/${remote}/${base}`])]) {
    const answer = await git($, folder, ['merge-base', '--is-ancestor', tip, ref])
    if (answer !== 'missing' && answer.exitCode === 0) return true
  }
  return false
}

/** The branch's pull request, or `null` where there is none and where none can be asked for, as without `gh`. */
async function askPull($: EngineInterface, folder: string, branch: string): Promise<Pull | null> {
  const question = ['gh', 'pr', 'view', branch, '--json', 'state,headRefOid']
  const answer = await answerOf($.process.run(question, { cwd: folder, ...remotely }))
  if (answer?.exitCode !== 0) return null
  const { state, headRefOid } = JSON.parse(answer.stdout) as { readonly state: string; readonly headRefOid: string }
  return { head: headRefOid, isMerged: state === 'MERGED' }
}

/** What the program answered, or `null` where it could not be started or did not come back in its time. */
const answerOf = (call: Promise<GitResult | 'missing'>): Promise<GitResult | null> =>
  call.then(
    (answer) => (answer === 'missing' ? null : answer),
    () => null,
  )

const firstLine = (answer: GitResult | 'missing'): string | null => {
  if (answer === 'missing' || answer.exitCode !== 0) return null
  return answer.stdout.split('\n')[0]?.trim() || null
}
