// The workspace of a session: what `open` judges before its first write, and what it makes once the record stands.
import type { EngineInterface } from 'claude-code'
import { findOpenSession } from '../core/holder.ts'
import { workFile, workFolder } from '../core/paths.ts'
import { asWork, type Session, type Work } from '../core/records.ts'
import type { Call, Outcome, Phase, Scope } from '../core/types.ts'
import { type Change, isPrivateName, keptOut, listStatus } from '../io/commit-own.ts'
import { raiseBase } from '../io/base-level.ts'
import { ask, git, isIn, whatHolds } from '../io/git.ts'
import { setUpGit } from '../io/git-setup.ts'
import { historyOf } from '../io/history.ts'
import { isHomeBranch } from '../io/home-branch.ts'
import { refusedPlaceOf } from '../io/refused-places.ts'
import { remoteOf } from '../io/remote.ts'
import { cutBranch } from '../io/session-cut.ts'
import { changeJson, readJson } from '../io/store.ts'
import { isAnswered, syncedOf } from '../io/synced.ts'
import { endUnwritten, nameFile } from '../io/work.ts'
import { below, spellPath } from '../io/workspace.ts'
import { describeRaised } from '../text/base-level.ts'
import { openWorkspaceTexts } from '../text/open-workspace.ts'
import { workTexts } from '../text/work.ts'
import { tellFault } from './sections.ts'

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
    /** The changes in no commit, which come along on the session's branch. None where it has begun already. */
    readonly carried: readonly Change[]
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
  if (place !== null) {
    // The top of a repository counts as the folder, and the person may have opened one further down.
    const isOpened = (await spellPath($, await $.session.root())) === workspace
    return no(
      isOpened
        ? openWorkspaceTexts.refusedPlace(place)
        : openWorkspaceTexts.insideRefused(place, below(workspace, '.git')),
    )
  }
  const holds = await whatHolds($, workspace, 'person')
  if (holds !== null) return no(holds)
  const history = await historyOf($, workspace)
  switch (history.git) {
    case 'missing':
      return no(openWorkspaceTexts.gitMissing)
    case 'unreadable':
      return no(workTexts.gitNeeded(history.refusal))
    case 'yes': {
      const record = await readJson($, workFile(workFolder(call.place.roots, work)), asWork)
      const session = record.kind === 'found' ? findOpenSession(record.value) : null
      if (session?.beganAt !== undefined) return { kind: 'judged', found: { hasGit: true, carried: [] } }
      const listed = await listChanges($, call)
      if (listed.kind === 'failed') return no(openWorkspaceTexts.notLooked(listed.text))
      return { kind: 'judged', found: { hasGit: true, carried: listed.changes } }
    }
    case 'no':
      // The set-up goes on in a repository that it made itself.
      if (history.hasRepository && !(await isHomeBranch($, call))) return no(await askForCommit($, call))
      return { kind: 'judged', found: { hasGit: false, carried: [] } }
  }
}

const no = (text: string): Outcome => ({ kind: 'failed', text })

async function askForCommit($: EngineInterface, scope: Scope): Promise<string> {
  const listed = await listChanges($, scope)
  if (listed.kind === 'failed') return openWorkspaceTexts.notLooked(listed.text)
  const { denied, secret, shut } = await keptOut($, scope, listed.changes)
  const paths = listed.changes.map(({ path }) => path)
  // One that the person has staged already is in the next commit, so it is named by its name alone.
  const unfit = new Set([...denied, ...secret, ...shut, ...paths.filter(isPrivateName)])
  const halfStaged = listed.changes.filter(({ code }) => /^[^ ?][^ ]$/.test(code)).map(({ path }) => path)
  return openWorkspaceTexts.firstCommitNeeded([...unfit].sort(), halfStaged)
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
  // A repository that was made just now has no remote.
  const sessions = record.kind === 'found' ? record.value.sessions : []
  const raised = found.hasGit ? await bringBaseUp($, call, session, sessions) : null
  const said = [...setUp.said, ...(raised === null ? [] : [raised])]
  const setting = { file, session, carried: found.carried, setUp: said }
  if (said.length === 0) return cutAndRecord($, call, setting)
  try {
    return await cutAndRecord($, call, setting)
  } catch (error) {
    if (call.signal.aborted) throw error
    return stop(said, await tellFault($, call, error, call, 'open'))
  }
}

/**
 * Brings the project's own base up to the remote's as last fetched, before the session's branch is cut from it or, in a
 * folder orchestra set up, the session begins on it, and says what came of it. A base the call names stays as it is: that is how the person says no, or builds on another branch.
 */
async function bringBaseUp(
  $: EngineInterface,
  call: Call,
  session: Session,
  sessions: readonly Session[],
): Promise<string | null> {
  if (call.input.base !== undefined || session.branch !== null) return null
  const history = await historyOf($, call.place.workspace)
  if (history.git !== 'yes' || history.mainCheckout !== null) return null
  const raised = await raiseBase($, call, sessions)
  return raised === null ? null : describeRaised(raised)
}

interface Setting {
  /** The work's record. */
  readonly file: string
  readonly session: Session
  readonly carried: readonly Change[]
  /** What the set-up of git and the step of the base said. The next call finds both done and does not say it again. */
  readonly setUp: readonly string[]
}

async function cutAndRecord(
  $: EngineInterface,
  call: Call,
  { file, session, carried, setUp }: Setting,
): Promise<Phase> {
  const cut = await cutBranch($, call, session.name, (call.input.base as string | undefined) ?? null)
  if (cut.kind === 'stops') return stop(setUp, cut.text)

  // All that is said is reckoned before the record says that the session began, after which no call says it again.
  const said = [...setUp, ...cut.said]
  if (carried.length > 0) {
    const { denied, secret, shut } = await keptOut($, call, carried)
    const unfit = [...denied, ...secret, ...shut].sort()
    if (unfit.length > 0) said.push(openWorkspaceTexts.keptOut(unfit))
  }
  if (await isGitNew($)) said.push(openWorkspaceTexts.gitSince)
  if (await isTreeForeign($, call.place.workspace)) said.push(openWorkspaceTexts.newSessionNeeded)
  // A second call finds both fields and leaves them, since commits of the session may stand on its branch by then.
  const isBegun = session.beganAt !== undefined
  const began = isBegun ? {} : { beganAt: await findBegin($, call, session), carried: carried.map(({ path }) => path) }
  const remote = await remoteOf($, call.place.workspace)
  const written = await changeJson($, call, file, asWork, (old) =>
    old === null || (isBegun && old.remote === remote)
      ? null
      : { remote, sessions: old.sessions.map((one) => (one.name === session.name ? { ...one, ...began } : one)) },
  )
  const unwritten = endUnwritten(written)
  return unwritten === null ? { kind: 'goes', said } : stop(said, unwritten.text)
}

/** How it stops, behind what was said until then. A call whose folder went to another conversation is not made again. */
function stop(said: readonly string[], text: string): Phase {
  const next = text.includes(workTexts.stopped) ? [] : [openWorkspaceTexts.callAgain]
  return { kind: 'stops', text: [...said, text, ...next].join('\n\n') }
}

/**
 * The commit a session begins at, once its branch is checked out. Where an earlier call was cut short behind the branch,
 * commits may stand on it already, and it began where the branch left its base.
 */
async function findBegin($: EngineInterface, { place }: Scope, { branch, base }: Session): Promise<string> {
  const { workspace } = place
  const all = branch === null || base === null ? '' : await ask($, workspace, ['for-each-ref', '--format=%(refname)'])
  // The record holds the base's name without the remote's, so which of these the branch was cut from is not known. It is
  // the one whose commits reach furthest into the branch.
  const refs = all.split('\n').filter((ref) => ref.replace(/^refs\/(?:heads|remotes\/[^/]+)\//, '') === base)
  let began: string | null = null
  for (const ref of refs) {
    const left = await git($, workspace, ['merge-base', 'HEAD', ref])
    if (left === 'missing' || left.exitCode !== 0) continue
    const commit = left.stdout.trim()
    const isLater = began === null || (await isIn($, workspace, began, commit, 'no'))
    if (isLater) began = commit
  }
  return began ?? (await ask($, workspace, ['rev-parse', 'HEAD'])).trim()
}

/**
 * The longest list that is kept, in bytes. A path takes up to three times as much in the record as git prints for it, and
 * Claude Code writes no file above 4 MiB and hands on no more than that of what a program prints (docs/platform.md, D21).
 */
const mostListed = 1024 * 1024

/** What is in no commit yet, both paths of a renamed file among it, or why there is no list that can be kept. */
async function listChanges($: EngineInterface, { place }: Scope): ReturnType<typeof listStatus> {
  const listed = await listStatus($, place.workspace)
  if (listed.kind === 'failed') return listed
  const { length } = new TextEncoder().encode(listed.changes.map(({ path }) => path).join('\0'))
  return length > mostListed ? { kind: 'failed', text: openWorkspaceTexts.tooMany } : listed
}

/** Whether git was set up in this conversation, below a repository that ignores the folder. */
export async function isTreeForeign($: EngineInterface, workspace: string): Promise<boolean> {
  if (!(await isGitNew($))) return false
  // The folder has a git of its own by now, so the one further up is asked from the folder above.
  const answer = await git($, workspace, ['-C', '..', 'check-ignore', '-q', workspace])
  return answer !== 'missing' && answer.exitCode === 0
}

/** Whether git was set up in this conversation, also before a compaction. A new one begins with an empty state. */
export async function isGitNew($: EngineInterface): Promise<boolean> {
  return (await $.state.get({ plugin: 'orchestra', key: 'gitSetUp' })).value === true
}
