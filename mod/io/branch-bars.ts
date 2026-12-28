// What bars a `gate` and a commit of the project's settings, asked before each.
import type { EngineInterface } from 'claude-code'
import type { Call, Phase, Scope } from '../core/types.ts'
import { branchBarTexts } from '../text/branch-bars.ts'
import { readAtHand } from './at-hand.ts'
import { git, whatHolds } from './git.ts'
import { takeBranch } from './own-changes.ts'
import { nameFile } from './work.ts'

const stops = (text: string): Phase<never> => ({ kind: 'stops', text })

/** What a `gate` works on, as `barOf` read it. */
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
  const found = await readAtHand($, scope)
  if (found.kind === 'replaced') return stops(branchBarTexts.replaced)
  if (found.kind === 'unreadable') {
    const told = nameFile(found.file)
    return stops(found.of === 'folder' ? branchBarTexts.holderUnknown(told) : branchBarTexts.workUnread(told))
  }
  if (found.kind !== 'found' || found.session === null) return stops(branchBarTexts.noSession)
  const { held, folder, work, session } = found
  if (session.branch === null) return stops(branchBarTexts.noBranch(session.name, work.kind))

  const holds = await whatHolds($, scope.place.workspace)
  if (holds !== null) return stops(holds)
  const at = await branchAt($, scope.place.workspace)
  if (at.kind === 'stops') return at
  const branch = at.branch === session.branch ? session.branch : await takeBranch($, scope)
  if (branch === null) return stops(branchBarTexts.otherBranch(at.branch, session.branch))
  return { kind: 'goes', said: [], work: held.work, folder, session: session.name, branch }
}

/** The branch a checkout stands on, `null` where it stands on none, or git's words where it does not say. */
export async function branchAt($: EngineInterface, folder: string): Promise<Phase<{ readonly branch: string | null }>> {
  const shown = await git($, folder, ['branch', '--show-current'])
  if (shown.kind === 'missing') return stops(branchBarTexts.noGit)
  if (shown.kind !== 'done') return stops(branchBarTexts.gitRefusal(folder, shown.words))
  const branch = shown.printed.trim()
  return { kind: 'goes', said: [], branch: branch === '' ? null : branch }
}
