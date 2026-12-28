/** What bars a `gate` and a commit of the project's settings. Each says how the session's branch was left and what to do. */
import type { Work } from '../core/records.ts'
import { workTexts } from './work.ts'

const unchanged = "The session's branch stays as it was."

export const branchBarTexts = {
  replaced: `Another conversation has taken this folder since. ${unchanged} /orchestra:status shows where the work stands.`,
  /** `told` is the sentence on the folder's file. */
  holderUnknown: (told: string): string => `${told} So it is not known which conversation works here. ${unchanged}`,
  noSession:
    'No session of a work is open in this conversation, so there is no branch to change. ' +
    'Call "begin": it goes on with a session that is open, or says how the operation "open" begins one.',
  /** `told` is the sentence on the work's file. */
  workUnread: (told: string): string => `${told} ${unchanged}`,
  noBranch: (session: string, kind: Work['kind']): string =>
    kind === 'build'
      ? `The session "${session}" has no Git branch yet, since setting it up did not finish. Call "open" for this ` +
        'session again, then make the same call.'
      : `This work is of the kind "${kind}", which has no Git branch for the check to run on. Once the person wants ` +
        'something changed, call "open" with the name of this work and "kind" at "build".',
  noGit: `Git could not be started, so the branch checked out is not known. ${unchanged}`,
  gitRefusal: (folder: string, words: string): string =>
    `Git would not read the folder ${folder}. It said:\n${workTexts.quote(words)}\n${unchanged}`,
  otherBranch: (branch: string | null, recorded: string): string =>
    branch === null
      ? 'Git has no branch checked out in this folder, as in the middle of a rebase. This session works on the Git ' +
        `branch "${recorded}". Nothing was changed. The person finishes or ends what is open there first; then switch ` +
        `to "${recorded}" and make the same call.`
      : `Git has the branch "${branch}" checked out in this folder, but this session works on "${recorded}". Neither ` +
        `was changed. Switch back to "${recorded}" and make the same call.`,
}
