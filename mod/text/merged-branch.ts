// What `begin` and `end` say of the branch of a session.
import { workTexts } from './work.ts'

/** Why the branch stays on this computer, each behind "stays on this computer, since ". */
export const branchReasons = {
  notMerged: 'its pull request is not merged',
  otherCommit: 'its last commit is not the one that was merged, so it may hold work that is not merged',
  /** `gh` answers alike where there is no pull request and where it cannot ask. */
  notInBase: (base: string): string =>
    `no merged pull request of it was found, or GitHub could not be asked, and ${base} does not hold all its commits`,
  hasChanges: 'the folder stands on it and holds changes that are in no Git commit yet',
}

const deleted = (branch: string, places: readonly string[]): string =>
  `Nothing on the Git branch ${branch} is left to merge, so it was deleted on ${places.join(' and on ')}.`
const here = 'this computer'

export const branchTexts = {
  stays: (branch: string, reason: string): string =>
    `The Git branch ${branch} stays on this computer, since ${reason}.`,
  /** Behind it at a start, for work that is not in the base. The closing message of the session has a sentence of its own. */
  toMerge: (base: string): string => `If you want that work in ${base}, tell Claude to merge it with Git.`,
  refused: (branch: string, words: string): string =>
    `The Git branch ${branch} stays on this computer, since Git did not allow it to go. It said:\n${workTexts.quote(words.trim())}`,
  here,
  there: (remote: string): string => `the server (${remote})`,
  /** It is said of a branch without a commit of its own too. */
  deleted,
  /** Where the checkout was moved: the files change under the person, and what was merged on the host may be missing here. */
  moved: (branch: string, base: string, needsPull: boolean, places: readonly string[] = [here]): string =>
    `${deleted(branch, places)} The folder now stands on ${base}` +
    (needsPull ? '; work merged on GitHub shows here after the next git pull.' : '.'),
  /** Behind `moved` where the next session brings up the base. */
  comesLater:
    'Work merged on GitHub is not in it yet: it comes with the next session that builds here, or with git pull.',
  staysThere: (branch: string, remote: string): string =>
    `The Git branch ${branch} stays on the server (${remote}), since a commit there differs from the one that was merged.`,
  /** `words` is `null` where the server did not answer. */
  refusedThere: (branch: string, remote: string, words: string | null): string =>
    `The Git branch ${branch} is merged, and orchestra could not delete it on the server (${remote}). ` +
    (words === null ? 'It did not answer in time.' : `Git said:\n${workTexts.quote(words.trim())}`),
}
