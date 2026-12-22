// The branch of a session that goes on, beside the person's changes that are in no commit: nothing of orchestra's stashes
// or overwrites them.
import type { EngineInterface } from 'claude-code'
import { findOpenSession } from '../core/holder.ts'
import type { Work } from '../core/records.ts'
import type { Call, Phase } from '../core/types.ts'
import { folderTexts } from '../text/folder.ts'
import { ownChangesTexts } from '../text/own-changes.ts'
import { sessionCutTexts } from '../text/session-cut.ts'
import { workTexts } from '../text/work.ts'
import { git } from './git.ts'
import { historyOf } from './history.ts'
import { isReachable, switchTo } from './session-cut.ts'

const goes: Phase = { kind: 'goes', said: [] }
const stops = (text: string): Phase => ({ kind: 'stops', text })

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
  if (history.git === 'missing') return stops(await sayInstall($))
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
  const tip = await git($, folder, ['rev-parse', '--verify', '--quiet', `refs/heads/${branch}`])
  const isThere = tip !== 'missing' && tip.exitCode === 0
  return stops(
    isThere ? sessionCutTexts.notSwitched(branch, switched.words) : ownChangesTexts.notThere(whose, switched.words),
  )
}

/** That Git is missing, with what installs it on this system. */
export async function sayInstall($: EngineInterface): Promise<string> {
  const { platform } = await $.session.info()
  return folderTexts.install[platform === 'windows' || platform === 'macos' ? platform : 'linux']
}
