// What `begin` says where the session's branch is not the one checked out.
import { sessionCutTexts } from './session-cut.ts'
import { workTexts } from './work.ts'

/** The session whose branch it is. */
interface Whose {
  readonly work: string
  readonly branch: string
}

/** The call that sets the open session up once more. The words stand in the request already, so none is added. */
const againBy = (work: string): string =>
  `\`open\` with the work "${work}" and, as "request", the last sentence of its request.md once more`
/** `open` makes a branch, checks the old one out or takes the one that stands, by what it finds. */
const byOpen = (whose: Whose): string =>
  `${againBy(whose.work)} puts the session on a Git branch again, which may lack the commits of the old one.`

export const ownChangesTexts = {
  unfinished: (work: string, session: string): string =>
    `Setting up the session "${session}" did not finish. ${againBy(work)} finishes it.`,
  notThere: (whose: Whose, words: string): string =>
    `This session's Git branch "${whose.branch}" does not exist, so this folder is still on the branch it was on. ` +
    `Git said:\n${workTexts.quote(words)}\n\nIf the branch was renamed, or only the remote still has it, bring it back ` +
    `in Git under this name first. Otherwise ${byOpen(whose)}`,
  noCommits: (whose: Whose): string =>
    `No Git commit is checked out in this folder, so this session's branch "${whose.branch}" was not checked out ` +
    `either. ${byOpen(whose)}`,
  /** Behind what installs Git, which asks for the request of a new start. */
  goesOnAlone: 'A work waits here, so `/orchestra:start` alone goes on with it.',
  onNoBranch: `${sessionCutTexts.onNoBranch} Then make this call again.`,
  /** `standing` is the branch checked out, or `null` for none. */
  leftAlone: (whose: Whose, standing: string | null): string =>
    'This folder is a second checkout of the project (a Git worktree). It stands on ' +
    `${standing === null ? 'no Git branch' : `the Git branch "${standing}"`} and not on this session's branch ` +
    `"${whose.branch}", and nothing was switched. ${byOpen(whose)}`,
}
