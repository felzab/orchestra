// What `begin` says where the session's branch is not the one checked out.
import { workTexts } from './work.ts'

/** The session whose branch it is. */
interface Whose {
  readonly work: string
  readonly session: string
  readonly branch: string
}

const openCall = ({ work, session }: Whose): string => `/orchestra:do open work=${work} session=${session}`
const makesAnew = (whose: Whose): string =>
  `${openCall(whose)} makes it anew, without any commit that stood on the old one.`

export const ownChangesTexts = {
  notThere: (whose: Whose, words: string): string =>
    `This session's Git branch "${whose.branch}" does not exist, so this folder is still on the branch it was on. ` +
    `Git said:\n${workTexts.quote(words)}\n\n${makesAnew(whose)}`,
  noCommits: (whose: Whose): string =>
    `This folder has no Git commits of its own any more, so this session's branch "${whose.branch}" is not there. ` +
    makesAnew(whose),
  /** `standing` is the branch checked out, or `null` for none. */
  leftAlone: (whose: Whose, standing: string | null): string =>
    `This worktree stands on ${standing === null ? 'no Git branch' : `the Git branch "${standing}"`} and not on this ` +
    `session's branch "${whose.branch}". Nothing was switched, since begin switches no branch in a worktree. ` +
    `${openCall(whose)} checks the session's branch out.`,
}
