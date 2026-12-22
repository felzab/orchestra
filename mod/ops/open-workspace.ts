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
  /** What stands in the way of a session that builds, or `null` for one that needs no git, for which nothing is made. */
  readonly found: { readonly hasGit: boolean; readonly outer: string | null } | null
}

/**
 * How the call ends where nothing may be set up in this folder or a field is missing, and otherwise what was judged. It
 * ends without a refusal, since the dispatch would write one into the log of the work, and nothing may change.
 */
export async function judgeWorkspace(
  $: EngineInterface,
  call: Call,
  { kind }: Pick<Wanted, 'kind'>,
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
    case 'yes':
      return { kind: 'judged', found: { hasGit: true, outer: null } }
    case 'no':
      // The set-up goes on in a repository that it made itself.
      if (history.hasRepository && !(await isHomeBranch($, call))) return no(await askForCommit($, call))
      return { kind: 'judged', found: { hasGit: false, outer: history.outer } }
  }
}

const no = (text: string): Outcome => ({ kind: 'failed', text })

async function askForCommit($: EngineInterface, scope: Scope): Promise<string> {
  const changes = await listChanges($, scope)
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
  if (setUp.kind === 'stops') return again(setUp.text)
  const cut = await cutBranch($, call, session.name, (call.input.base as string | undefined) ?? null)
  if (cut.kind === 'stops') return again(cut.text)

  // A second call finds both fields and leaves them, since commits of the session may stand on its branch by then.
  const isBegun = session.beganAt !== undefined
  const changes = isBegun ? [] : await listChanges($, call)
  const began = isBegun ? {} : { beganAt: await findBegin($, call, session), carried: changes.map(({ path }) => path) }
  const remote = await remoteOf($, call.place.workspace)
  const written = await changeJson($, call, file, asWork, (old) =>
    old === null || (isBegun && old.remote === remote)
      ? null
      : { remote, sessions: old.sessions.map((one) => (one.name === session.name ? { ...one, ...began } : one)) },
  )
  const unwritten = endUnwritten(written)
  if (unwritten !== null) return again(unwritten.text)

  const unfit = isBegun
    ? []
    : await findKeptOut(
        $,
        call,
        changes.filter(({ code }) => code === '??'),
      )
  return {
    kind: 'goes',
    said: [
      ...setUp.said,
      ...cut.said,
      ...(unfit.length === 0 ? [] : [openWorkspaceTexts.keptOut(unfit)]),
      ...(found.outer === null ? [] : [openWorkspaceTexts.newSessionNeeded]),
    ],
  }
}

const again = (text: string): Phase => ({ kind: 'stops', text: `${text}\n\n${openWorkspaceTexts.callAgain}` })

/**
 * The commit a session begins at, once its branch is checked out. Where an earlier call was cut short behind the branch,
 * commits may stand on it already, and it began where the branch left its base.
 */
async function findBegin($: EngineInterface, { place }: Scope, { branch, base }: Session): Promise<string> {
  const left =
    branch === null || base === null ? 'missing' : await git($, place.workspace, ['merge-base', 'HEAD', base])
  if (left !== 'missing' && left.exitCode === 0) return left.stdout.trim()
  return (await ask($, place.workspace, ['rev-parse', 'HEAD'])).trim()
}

interface Change {
  /** The two letters of `git status`, the first for what is staged. */
  readonly code: string
  /** From the repository's root, as it stands on the disk. */
  readonly path: string
}

/** What is in no commit yet, each file of a new folder and both paths of a renamed file among it. */
async function listChanges($: EngineInterface, { place }: Scope): Promise<readonly Change[]> {
  const printed = await ask($, place.workspace, ['status', '--porcelain', '-z', '-uall', '--no-renames'])
  return printed
    .split('\0')
    .filter((entry) => entry !== '')
    .map((entry) => ({ code: entry.slice(0, 2), path: entry.slice(3) }))
}

/** Those of the changes that no commit may take: what the first commit of a folder leaves out, by its lines too. */
async function findKeptOut($: EngineInterface, scope: Scope, changes: readonly Change[]): Promise<readonly string[]> {
  const { denied, secret } = await keptOut($, scope)
  const lines = changes
    .map(({ path }) => path)
    .filter((path) => /(?:^|\/)(?:\.env[^/]*|[^/]*\.pem)(?:\/|$)/i.test(path))
  return [...new Set([...denied, ...secret, ...lines])].sort()
}

/** What git prints. A refusal is a fault here, since git has read the folder a moment before. */
async function ask($: EngineInterface, folder: string, question: readonly string[]): Promise<string> {
  const answer = await git($, folder, question)
  if (answer === 'missing' || answer.exitCode !== 0) {
    throw new Error(`git ${question.join(' ')}: ${answer === 'missing' ? answer : answer.stderr}`)
  }
  return answer.stdout
}
