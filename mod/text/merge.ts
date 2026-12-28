/** Why the step to a newer commit, or a commit of orchestra's own, stopped, how everything was left, and what to do. */
import { workTexts } from './work.ts'

const listed = (paths: readonly string[]): string => paths.map((path) => `- ${path}`).join('\n')

const again = 'Then make the same call again.'

export const mergeTexts = {
  refused: (words: string): string => `Git stopped with these words:\n${workTexts.quote(words)}`,
  late:
    'Git needed longer than ten minutes, so it was stopped. The project probably has a check that Git runs by itself ' +
    '(a hook), and it did not finish.',
  /** It stands where git's own words would. */
  noGit: 'Git could not be started.',

  held: (path: string): string => `Another program holds ${path} open. Close it there. ${again}`,
  /** Behind git's words where it refused over what the person has in the checkout. */
  ofPerson:
    "The files Git names here hold work of the person's that is in no Git commit yet, and they were left as they are. " +
    "If Git knows the file, commit the person's change in it. If Git does not know it, move or rename it. Do not delete " +
    `it and do not stash it. ${again}\n\n` +
    'If git status shows no change in the file: another program holds it open, or Git was told to pass over the change. ' +
    'Run git update-index --no-assume-unchanged <path>, then git update-index --no-skip-worktree <path>, and git ' +
    'status shows it.',
  /** Beside `ofPerson`: files that were staged and then changed again. */
  halfStaged: (paths: readonly string[]): string =>
    'Of these files Git also holds an earlier version, which was marked for the next commit (staged). Commit that one ' +
    `first, without naming a file. A commit that names the file would lose it:\n${listed(paths)}`,
  moved: (branch: string): string =>
    `The Git branch "${branch}" got another commit meanwhile, so nothing was changed. Make the same call again; it ` +
    'starts from the new commit.',
  /** Git itself refuses beside an open merge and an open cherry-pick. */
  openRevert:
    'A Git revert was begun in this folder and is not finished, so nothing was changed. Finish it with git revert ' +
    `--continue, or, to drop it, git revert --quit, which leaves every file as it is. ${again}`,

  /** In the session's checkout, where another program held one file of several. */
  halfWay: (paths: readonly string[]): string =>
    'Git stopped half way, and these files already hold what the new commit brings. They could not be put back. Run git ' +
    `--literal-pathspecs checkout -- <path> for each before the next try:\n${listed(paths)}`,
  /** Beside `halfWay`: a file that somebody wrote in the same moment. */
  changedByOther: (paths: readonly string[]): string =>
    'These files were changed while Git brought the new commit in, and they hold neither the last commit nor the new ' +
    `one. They were left as they are:\n${listed(paths)}`,
  lying: (paths: readonly string[]): string =>
    'These files stand where Git puts new ones. Look at each, and move or delete it before the next try:\n' +
    listed(paths),

  /** Beside a merge that went through. */
  stillThere: (paths: readonly string[]): string =>
    'Another program held these files open, so they are still there, though they are no longer part of the project. ' +
    `Close them and delete them:\n${listed(paths)}`,
}
