// What `begin` and `end` say of the branch of a session.
import { workTexts } from './work.ts'

/** Why the branch stays on this computer, each behind "stays on this computer, since ". */
export const branchReasons = {
  notMerged: 'its pull request is not merged',
  otherCommit: 'its last commit is not the one that was merged, so it may hold work that is not merged',
  /** `gh` answers alike where there is no pull request and where it cannot ask. */
  notInBase: (branch: string, base: string): string =>
    `no merged pull request of it was found, or GitHub could not be asked, and ${base} does not hold all its commits. If ` +
    `that work is not merged on GitHub, this brings it in: git switch ${base}, and then git merge ${branch}`,
  hasChanges: 'the folder stands on it and holds changes that are in no Git commit yet',
}

export const branchTexts = {
  stays: (branch: string, reason: string): string =>
    `The Git branch ${branch} stays on this computer, since ${reason}.`,
  refused: (branch: string, words: string): string =>
    `The Git branch ${branch} stays on this computer, since Git did not allow it to go. It said:\n${workTexts.quote(words.trim())}`,
  /**
   * Where the checkout was moved: the files change under the person, and the base may lack what was merged on the host. It
   * is said of a branch without a commit of its own too.
   */
  moved: (branch: string, base: string, hasRemote: boolean): string =>
    `Nothing on the Git branch ${branch} is left to merge, so it was deleted on this computer. The folder now stands on ${base}` +
    (hasRemote ? '; work merged on GitHub shows here after the next git pull.' : '.'),
  staysThere: (branch: string, remote: string): string =>
    `The Git branch ${branch} stays on the server (${remote}), since a commit there differs from the one that was merged.`,
  /** `words` is `null` where the server did not answer. */
  refusedThere: (branch: string, remote: string, words: string | null): string =>
    `The Git branch ${branch} is merged, and orchestra could not delete it on the server (${remote}). ` +
    (words === null ? 'It did not answer in time.' : `Git said:\n${workTexts.quote(words.trim())}`),
}
