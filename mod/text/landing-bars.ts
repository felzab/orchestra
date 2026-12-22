/** What bars a landing, a `gate` and an `undo`. Each says how the session's branch was left and what to do. */
import type { Work } from '../core/records.ts'

const unchanged = "The session's branch stays as it was."

export const landingBarTexts = {
  replaced: `Another conversation has taken this folder since. ${unchanged} /orchestra:status shows where the work stands.`,
  /** `told` is the sentence on the folder's file. */
  holderUnknown: (told: string): string => `${told} So it is not known which conversation works here. ${unchanged}`,
  noSession:
    'No session of a work is open in this conversation, so there is no branch to change. ' +
    'Open one with the operation "open", or go on with one by "begin".',
  noBranch: (session: string, kind: Work['kind']): string =>
    `The session "${session}" has no branch of its own; its work is of the kind "${kind}". Nothing can land in it. ` +
    'Only a session of the kind "build" has a branch: open one with the operation "open".',
  noGit: `Git could not be started, so the branch checked out is not known. ${unchanged}`,
  otherBranch: (branch: string | null, recorded: string): string =>
    `${branch === null ? 'No branch is checked out here' : `The branch "${branch}" is checked out here`}, and the ` +
    `session works on "${recorded}". Nothing was changed on either. Check out "${recorded}" again and make the same call.`,
}
