// What `open` answers where a session does not come to stand on its branch.
import { workTexts } from './work.ts'

export const sessionCutTexts = {
  notCut: (branch: string, words: string): string =>
    `Git did not make the branch "${branch}" for this session, so everything stands as it was. Git said:\n` +
    workTexts.quote(words),
  notSwitched: (branch: string, words: string): string =>
    `Git did not check out this session's branch "${branch}", so everything stands as it was. Git said:\n` +
    workTexts.quote(words),
  /** It stands in the place of git's own words. */
  gitMissing: 'Git could not be started on this computer.',
}
