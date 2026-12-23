// What an order says and refuses because of the folder's git.
import type { EngineInterface } from 'claude-code'
import { findJob, type Job, typeOf } from '../core/jobs.ts'
import type { BriefPart, BriefRefusal } from '../core/types.ts'
import { git } from '../io/git.ts'
import { briefGitTexts } from '../text/brief-git.ts'
import { landingBarTexts } from '../text/landing-bars.ts'
import { areDocuments, getsOwnTree, pathsOf } from './brief.ts'

/** They get a tree of their own and change nothing in the folder. */
const readers: readonly Job[] = ['review-proof', 'check-finding']

/**
 * Refuses an order whose agent would change the project's files where no tree can be made for it: in a folder without git
 * it would change the person's own files, and in the conversation that set git up below a repository that ignores the
 * folder Claude Code makes the tree of that other repository. While another branch than the session's is checked out, or
 * none, the tree would start at a foreign commit, which the landing would bring into the session.
 */
export function gitRefusal($: EngineInterface): BriefRefusal {
  return {
    name: 'git',
    isPassable: false,
    ask: async ({ job: name, item, input, session, folder, scope, history: askHistory }) => {
      const found = findJob(name)
      if (found.kind !== 'job') return null
      const { job } = found
      const paths = [...item.paths, ...pathsOf(input)]
      if (!(await getsOwnTree($, folder, { job, paths }))) return null
      const { workspace } = scope.place
      const history = await askHistory()
      if (history.git === 'yes') {
        if (await isTreeForeign($, workspace)) return briefGitTexts.newSessionNeeded
        if (session.branch === null || history.branch === session.branch) return null
        return landingBarTexts.otherBranch(history.branch, session.branch)
      }

      if (readers.includes(job)) return null
      const isFree = typeOf(job) !== 'writer' && (paths.length === 0 || (await areDocuments($, folder, paths)))
      if (isFree) return null
      if (history.git === 'missing') return briefGitTexts.gitMissing
      return history.git === 'no' ? briefGitTexts.noGit : briefGitTexts.gitUnreadable(history.refusal)
    },
  }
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

/** Says, in the conversation that set git up, that the folder has it now. */
export function gitSincePart($: EngineInterface): BriefPart {
  return {
    name: 'git since',
    applies: () => isGitNew($),
    text: () => Promise.resolve(briefGitTexts.gitSince),
  }
}
