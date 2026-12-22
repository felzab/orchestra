// What `begin` and `end` say of the branch of a session that stays.
import { onOneLine } from '../core/order.ts'

/** Why the branch stays on this computer, each behind "The branch <name> stays, since ". */
export const branchReasons = {
  notMerged: 'its pull request is not merged',
  otherCommit: 'its last commit here is not the one its merged pull request ended with',
  notInBase: (base: string | null): string =>
    `no merged pull request of it was found, and ${base === null ? 'no branch it started from is recorded' : `${base} does not hold all its commits`}`,
  hasChanges: 'it is checked out with changes that are in no commit',
  noBase: 'it is checked out, and no other branch to go to is recorded',
  gitRefused: (words: string): string => `git refused to take it away: ${onOneLine(words.trim())}`,
}

export const branchTexts = {
  stays: (branch: string, reason: string): string => `The branch ${branch} stays, since ${reason}.`,
  addedLater: (branch: string, remote: string): string =>
    `The branch ${branch} stays on ${remote}, since its last commit there is not the one its merged pull request ended with.`,
  staysThere: (branch: string, remote: string, words: string): string =>
    `The branch ${branch} is merged and could not be deleted on ${remote}. Git said: ${onOneLine(words.trim())}.`,
}
