// What bars a landing, a `gate` and an `undo`, asked before each and once more before the last merge.
import type { EngineInterface } from 'claude-code'
import { findOpenSession } from '../core/holder.ts'
import { workFile, workFolder } from '../core/paths.ts'
import { asWork } from '../core/records.ts'
import type { Call, Phase, Scope } from '../core/types.ts'
import { landingBarTexts } from '../text/landing-bars.ts'
import { git, whatHolds } from './git.ts'
import { look } from './holder.ts'
import { takeBranch } from './own-changes.ts'
import { readJson } from './store.ts'
import { nameFile } from './work.ts'

const stops = (text: string): Phase<never> => ({ kind: 'stops', text })

/** What a landing, a `gate` or an `undo` works on, as `barOf` read it. */
export interface Unbarred {
  readonly work: string
  /** The work's folder. */
  readonly folder: string
  /** The name of the open session, and its branch, which is checked out. */
  readonly session: string
  readonly branch: string
}

/**
 * Stops where another conversation holds the folder or another branch than the session's is checked out, unless the session
 * takes that one for its own.
 */
export async function barOf($: EngineInterface, scope: Scope & Partial<Pick<Call, 'notes'>>): Promise<Phase<Unbarred>> {
  const standing = await look($, scope)
  if (standing.kind === 'replaced') return stops(landingBarTexts.replaced)
  if (standing.kind === 'unknown') return stops(landingBarTexts.holderUnknown(nameFile(standing.file)))
  if (standing.kind === 'stranger') return stops(landingBarTexts.noSession)

  const folder = workFolder(scope.place.roots, standing.held.work)
  const work = await readJson($, workFile(folder), asWork)
  if (work.kind === 'unreadable') return stops(landingBarTexts.workUnread(nameFile(work.file)))
  const session = work.kind === 'found' ? findOpenSession(work.value) : null
  if (work.kind === 'missing' || session === null) return stops(landingBarTexts.noSession)
  if (session.branch === null) return stops(landingBarTexts.noBranch(session.name, work.value.kind))

  const holds = await whatHolds($, scope.place.workspace, 'person')
  if (holds !== null) return stops(holds)
  const at = await branchAt($, scope.place.workspace)
  if (at.kind === 'stops') return at
  const branch = at.branch === session.branch ? session.branch : await takeBranch($, scope, workFile(folder))
  if (branch === null) return stops(landingBarTexts.otherBranch(at.branch, session.branch))
  return { kind: 'goes', said: [], work: standing.held.work, folder, session: session.name, branch }
}

/** The branch a checkout stands on, `null` where it stands on none, or git's words where it does not say. */
export async function branchAt($: EngineInterface, folder: string): Promise<Phase<{ readonly branch: string | null }>> {
  const shown = await git($, folder, ['branch', '--show-current'])
  if (shown === 'missing') return stops(landingBarTexts.noGit)
  if (shown.exitCode !== 0) return stops(landingBarTexts.gitRefusal(folder, shown.stderr.trim()))
  const branch = shown.stdout.trim()
  return { kind: 'goes', said: [], branch: branch === '' ? null : branch }
}
