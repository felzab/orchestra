// The branch of a session that goes on, beside the person's changes that are in no commit: nothing of orchestra's stashes
// or overwrites them.
import type { EngineInterface } from 'claude-code'
import { findOpenSession } from '../core/holder.ts'
import { asWork, type Work } from '../core/records.ts'
import type { Call, Phase, Scope } from '../core/types.ts'
import { folderTexts } from '../text/folder.ts'
import { ownChangesTexts } from '../text/own-changes.ts'
import { sessionCutTexts } from '../text/session-cut.ts'
import { workTexts } from '../text/work.ts'
import { commitAt, git, isIn } from './git.ts'
import { historyOf } from './history.ts'
import { checkedOut } from './merged-branch.ts'
import { findBase, isReachable, switchTo } from './session-cut.ts'
import { changeJson, readJson } from './store.ts'
import { commitOf } from './tree-record.ts'
import { endUnwritten } from './work.ts'
import { findAllWorks } from './works.ts'

const goes: Phase = { kind: 'goes', said: [] }
const stops = (text: string): Phase => ({ kind: 'stops', text })

/**
 * Has the open session in this record take the branch that is checked out where its work went on there, as under a name the
 * project's rules ask for, notes that for the answer and gives its name, or else `null`. That branch holds the session's own,
 * or the commit it began at where that one was renamed, and its commits since the start are all younger than the session, so
 * that no older work counts as this one's. It is not orchestra's to delete, since it may be the person's. The session's
 * first branch goes where it held none of the work. While that one is checked out Git is asked for the branch alone.
 */
export async function takeBranch($: EngineInterface, scope: Scope & Partial<Pick<Call, 'notes'>>, file: string): Promise<string | null> {
  const { roots, workspace } = scope.place
  const work = await readJson($, file, asWork)
  const session = work.kind === 'found' ? findOpenSession(work.value) : null
  if (session === null || session.branch === null || session.base === null || session.beganAt === undefined) return null
  const own = session.branch
  const branch = await checkedOut($, workspace)
  if (branch === null || branch === own) return null
  const history = await historyOf($, workspace)
  if (history.git !== 'yes' || history.mainCheckout !== null) return null
  if (branch === session.base || branch === (await findBase($, scope, null, null))?.name) return null
  const left = await commitAt($, workspace, `refs/heads/${own}`)
  if (!(await isIn($, workspace, left ?? session.beganAt, 'HEAD', 'no'))) return null
  // What a merge of the main version brought along may be older.
  const listed = await git($, workspace, ['log', '--first-parent', '--format=%cI', `${session.beganAt}..HEAD`])
  if (listed === 'missing' || listed.exitCode !== 0) return null
  const since = listed.stdout.split('\n').filter((at) => at !== '')
  if (since.length === 0 || since.some((at) => Date.parse(at) < Date.parse(session.start))) return null
  const { items } = await findAllWorks($, roots)
  if (items.some((one) => one.workspace === workspace && one.sessions.some((other) => other.branch === branch))) return null
  const written = await changeJson($, scope, file, asWork, (old) =>
    old === null ? null : { sessions: old.sessions.map((one) => (one.name === session.name ? { ...one, branch, isBranchOurs: false } : one)) },
  )
  const unwritten = endUnwritten(written)
  if (unwritten !== null) throw new Error(unwritten.text)
  const isEmpty = session.isBranchOurs === true && left === session.beganAt
  const deleted = isEmpty ? await git($, workspace, ['branch', '-d', own]) : 'missing'
  scope.notes?.push(workTexts.branchTaken(branch, own, deleted !== 'missing' && deleted.exitCode === 0))
  return branch
}

/**
 * Checks out the branch of the session `begin` goes on with, before anything is dispatched or written in the project. It
 * makes none, which is `open`'s to do, and switches nothing in a linked worktree.
 */
export async function seeToBranch($: EngineInterface, call: Call, work: Work): Promise<Phase> {
  const session = findOpenSession(work)
  if (session === null) return goes
  // The last step of `open` writes it, so without it the branch or Git itself may be missing.
  if (work.kind === 'build' && session.beganAt === undefined)
    return stops(ownChangesTexts.unfinished(work.name, session.name))
  if (session.branch === null) return goes
  const { branch } = session
  const whose = { work: work.name, session: session.name, branch }
  const folder = call.place.workspace

  const history = await historyOf($, folder)
  if (history.git === 'missing') return stops(`${await sayInstall($)}\n${ownChangesTexts.goesOnAlone}`)
  if (history.git === 'unreadable') return stops(workTexts.gitRefusal(history.refusal))
  // Where a repository further up ignores the folder, a switch here would move that one.
  if (history.git === 'no') return stops(ownChangesTexts.noCommits(whose))
  if (history.branch === branch) return goes
  if (history.mainCheckout !== null) return stops(ownChangesTexts.leftAlone(whose, history.branch))
  if (history.branch === null && !(await isReachable($, folder, history.commit))) {
    return stops(ownChangesTexts.onNoBranch)
  }

  call.signal.throwIfAborted()
  // Else git makes a branch that only a remote still has anew from there, without the commits that were never pushed
  // (git-switch, "--guess").
  const switched = await switchTo($, folder, ['--no-guess', branch])
  if (switched.kind === 'done') return goes
  if (switched.kind === 'partly') return stops(sessionCutTexts.filesHeld(switched.words))
  const isThere = (await commitOf($, folder, `refs/heads/${branch}`)) !== null
  return stops(
    isThere ? sessionCutTexts.notSwitched(branch, switched.words) : ownChangesTexts.notThere(whose, switched.words),
  )
}

/** That Git is missing, with what installs it on this system. */
export async function sayInstall($: EngineInterface): Promise<string> {
  const { platform } = await $.session.info()
  return folderTexts.install[platform === 'windows' || platform === 'macos' ? platform : 'linux']
}
