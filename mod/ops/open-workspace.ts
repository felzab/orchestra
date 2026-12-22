// The workspace of a session: what `open` judges before its first write, and what it makes once the record stands.
import type { EngineInterface } from 'claude-code'
import { findOpenSession } from '../core/holder.ts'
import { workFile, workFolder } from '../core/paths.ts'
import { asWork, type Session, type Work } from '../core/records.ts'
import type { Call, Outcome, Phase, Scope } from '../core/types.ts'
import { keptOut } from '../io/commit-own.ts'
import { git } from '../io/git.ts'
import { setUpGit } from '../io/git-setup.ts'
import { historyOf } from '../io/history.ts'
import { isHomeBranch } from '../io/home-branch.ts'
import { refusedPlaceOf } from '../io/refused-places.ts'
import { remoteOf } from '../io/remote.ts'
import { cutBranch } from '../io/session-cut.ts'
import { changeJson, readJson } from '../io/store.ts'
import { isAnswered, syncedOf } from '../io/synced.ts'
import { endUnwritten, nameFile } from '../io/work.ts'
import { openWorkspaceTexts } from '../text/open-workspace.ts'
import { workTexts } from '../text/work.ts'

/** What the call says of the workspace, beside the work it names. */
export interface Wanted {
  readonly work: string
  /** `null` for a planned session, whose call gives none and which counts as `build`. */
  readonly kind: Work['kind'] | null
}

/** What was judged of the folder, as `makeWorkspace` takes it. */
export interface Judged {
  readonly kind: 'judged'
  /** `null` for a session that needs no git, for which nothing is made. */
  readonly found: {
    readonly hasGit: boolean
    /** What was in no commit, which comes along on the session's branch. None where the session has begun already. */
    readonly changes: readonly Change[]
  } | null
}

/**
 * How the call ends where nothing may be set up in this folder or a field is missing, and otherwise what was judged. It
 * ends without a refusal, since the dispatch would write one into the log of the work, and nothing may change.
 */
export async function judgeWorkspace(
  $: EngineInterface,
  call: Call,
  { work, kind }: Wanted,
): Promise<Outcome | Judged> {
  const isPlan = kind === 'plan'
  if (!isPlan && kind !== 'build' && kind !== null) return { kind: 'judged', found: null }
  const { workspace } = call.place
  const synced = await syncedOf($, workspace)
  if (synced?.isCertain === true) return no(openWorkspaceTexts.synced(synced.service))
  // The record is read as it stands before this call, so a session that only read is no answer.
  if (synced !== null && call.input.place === undefined && !(await isAnswered($, call))) {
    return no(openWorkspaceTexts.placeNeeded(synced.service))
  }
  if (isPlan) return { kind: 'judged', found: null }

  const place = await refusedPlaceOf($, workspace)
  if (place !== null) return no(openWorkspaceTexts.refusedPlace(place))
  const history = await historyOf($, workspace)
  switch (history.git) {
    case 'missing':
      return no(openWorkspaceTexts.gitMissing)
    case 'unreadable':
      return no(workTexts.gitNeeded(history.refusal))
    case 'yes': {
      const record = await readJson($, workFile(workFolder(call.place.roots, work)), asWork)
      const session = record.kind === 'found' ? findOpenSession(record.value) : null
      const changes = session?.beganAt === undefined ? await listChanges($, call) : []
      if (changes === null) return no(openWorkspaceTexts.tooMany)
      return { kind: 'judged', found: { hasGit: true, changes } }
    }
    case 'no':
      // The set-up goes on in a repository that it made itself.
      if (history.hasRepository && !(await isHomeBranch($, call))) return no(await askForCommit($, call))
      return { kind: 'judged', found: { hasGit: false, changes: [] } }
  }
}

const no = (text: string): Outcome => ({ kind: 'failed', text })

async function askForCommit($: EngineInterface, scope: Scope): Promise<string> {
  const changes = await listChanges($, scope)
  if (changes === null) return openWorkspaceTexts.tooMany
  const halfStaged = changes.filter(({ code }) => /^[^ ?][^ ]$/.test(code)).map(({ path }) => path)
  return openWorkspaceTexts.firstCommitNeeded(await findKeptOut($, scope, changes), halfStaged)
}

/**
 * Sets up what the session of this work needs, and writes it into the session's record, but for the branch's three fields,
 * which `cutBranch` writes. Where a step stops, the record stands, and the same call again goes on from there.
 */
export async function makeWorkspace($: EngineInterface, call: Call, work: string, { found }: Judged): Promise<Phase> {
  if (found === null) return { kind: 'goes', said: [] }
  const file = workFile(workFolder(call.place.roots, work))
  const record = await readJson($, file, asWork)
  if (record.kind === 'unreadable') return { kind: 'stops', text: nameFile(record.file) }
  const session = record.kind === 'found' ? findOpenSession(record.value) : null
  if (session === null) return { kind: 'stops', text: workTexts.noWork(work) }

  const setUp: Phase = found.hasGit ? { kind: 'goes', said: [] } : await setUpGit($, call)
  if (setUp.kind === 'stops') return stop([], setUp.text)
  const cut = await cutBranch($, call, session.name, (call.input.base as string | undefined) ?? null)
  // The next call finds git there and does not say again what the set-up said.
  if (cut.kind === 'stops') return stop(setUp.said, cut.text)

  // All that is said is reckoned before the record says that the session began, after which no call says it again.
  const unfit = await findKeptOut(
    $,
    call,
    found.changes.filter(({ code }) => code === '??'),
  )
  // A second call finds both fields and leaves them, since commits of the session may stand on its branch by then.
  const isBegun = session.beganAt !== undefined
  const began = isBegun
    ? {}
    : { beganAt: await findBegin($, call, session), carried: found.changes.map(({ path }) => path) }
  const remote = await remoteOf($, call.place.workspace)
  const written = await changeJson($, call, file, asWork, (old) =>
    old === null || (isBegun && old.remote === remote)
      ? null
      : { remote, sessions: old.sessions.map((one) => (one.name === session.name ? { ...one, ...began } : one)) },
  )
  const unwritten = endUnwritten(written)
  if (unwritten !== null) return stop([...setUp.said, ...cut.said], unwritten.text)
  return {
    kind: 'goes',
    said: [
      ...setUp.said,
      ...cut.said,
      ...(unfit.length === 0 ? [] : [openWorkspaceTexts.keptOut(unfit)]),
      ...(await sayGitSince($, call)),
    ],
  }
}

/** How it stops, behind what was said until then. A call whose folder went to another conversation is not made again. */
function stop(said: readonly string[], text: string): Phase {
  const next = text.includes(workTexts.stopped) ? [] : [openWorkspaceTexts.callAgain]
  return { kind: 'stops', text: [...said, text, ...next].join('\n\n') }
}

/** What the conversation that set git up has to know of it, at each call, since an earlier one may have stopped. */
async function sayGitSince($: EngineInterface, { place: { workspace } }: Scope): Promise<readonly string[]> {
  if ((await $.state.get({ plugin: 'orchestra', key: 'gitSetUp' })).value !== true) return []
  // The folder has a git of its own by now, so the one further up is asked from the folder above, whose separator stands
  // at a root's end alone.
  const above = workspace.replace(/(?<=\/)[^/]+$/, '').replace(/(?<=[^/:])\/$/, '')
  const ignored = await git($, above, ['check-ignore', '-q', workspace])
  const isIgnored = ignored !== 'missing' && ignored.exitCode === 0
  return [openWorkspaceTexts.gitSince, ...(isIgnored ? [openWorkspaceTexts.newSessionNeeded] : [])]
}

/**
 * The commit a session begins at, once its branch is checked out. Where an earlier call was cut short behind the branch,
 * commits may stand on it already, and it began where the branch left its base.
 */
async function findBegin($: EngineInterface, { place }: Scope, { branch, base }: Session): Promise<string> {
  const { workspace } = place
  // The base's name stands in the record without the remote's, and the branch was cut from the one that holds the other.
  const refs = branch === null || base === null ? [] : [`refs/heads/${base}`, `refs/remotes/origin/${base}`]
  let began: string | null = null
  for (const ref of refs) {
    const left = await git($, workspace, ['merge-base', 'HEAD', ref])
    if (left === 'missing' || left.exitCode !== 0) continue
    const commit = left.stdout.trim()
    const isLater = began === null || (await isIn($, workspace, began, commit))
    if (isLater) began = commit
  }
  return began ?? (await ask($, workspace, ['rev-parse', 'HEAD'])).trim()
}

async function isIn($: EngineInterface, folder: string, commit: string, later: string): Promise<boolean> {
  const answer = await git($, folder, ['merge-base', '--is-ancestor', commit, later])
  return answer !== 'missing' && answer.exitCode === 0
}

interface Change {
  /** The two letters of `git status`, the first for what is staged. */
  readonly code: string
  /** From the repository's root, as it stands on the disk. */
  readonly path: string
}

/**
 * The longest list that is kept, in bytes. A path takes up to three times as much in the record as git prints for it, and
 * Claude Code writes no file above 4 MiB and hands on no more than that of what a program prints (docs/platform.md, D21).
 */
const mostListed = 1024 * 1024

/**
 * What is in no commit yet, each file of a new folder and both paths of a renamed file among it, or `null` where the list
 * is too long to keep.
 */
async function listChanges($: EngineInterface, { place }: Scope): Promise<readonly Change[] | null> {
  const printed = await ask($, place.workspace, ['status', '--porcelain', '-z', '-uall', '--no-renames'])
  if (new TextEncoder().encode(printed).length > mostListed) return null
  return printed
    .split('\0')
    .filter((entry) => entry !== '')
    .map((entry) => ({ code: entry.slice(0, 2), path: entry.slice(3) }))
}

/** Those of the changes that no commit may take: what the first commit of a folder leaves out, by its lines too. */
async function findKeptOut($: EngineInterface, scope: Scope, changes: readonly Change[]): Promise<readonly string[]> {
  if (changes.length === 0) return []
  const { denied, secret } = await keptOut($, scope)
  const lines = changes
    .map(({ path }) => path)
    .filter((path) => /(?:^|\/)(?:\.env[^/]*|[^/]*\.pem)(?:\/|$)/i.test(path))
  return [...new Set([...denied, ...secret, ...lines])].sort()
}

/** What git prints. A refusal is a fault here, since git has read the folder a moment before. */
async function ask($: EngineInterface, folder: string, question: readonly string[]): Promise<string> {
  // The most a call may take, since git reads every file of a large folder anew.
  const answer = await git($, folder, question, { timeoutMs: 600_000 })
  if (answer === 'missing' || answer.exitCode !== 0) {
    throw new Error(`git ${question.join(' ')}: ${answer === 'missing' ? answer : answer.stderr}`)
  }
  return answer.stdout
}
