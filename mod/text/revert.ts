/** Why Git did not take a landing back, how everything was left, and what to do. */
import { workTexts } from './work.ts'

const listed = (paths: readonly string[]): string => paths.map((path) => `- ${path}`).join('\n')

const again = 'Then make the same call again.'

export const revertTexts = {
  /** It stands where git's own words would. */
  noGit: 'Git could not be started.',
  open: (kind: 'merge' | 'revert' | 'cherry-pick'): string =>
    `A Git ${kind} was begun in this folder and is not finished, so nothing was changed. Finish it, or end it with ` +
    `git ${kind} --abort, which also takes away what was settled for it. ${again}`,
  refused: (words: string): string => `Git did not take the landing back:\n${workTexts.quote(words)}`,
  late:
    'Git needed longer than ten minutes, so it was stopped. The project probably has a check that Git runs at each ' +
    'commit (a hook), and it did not finish.',
  notHeld:
    'The Git branch checked out here does not hold what this landing changed, so there was nothing to take back.',
  unsaved: (paths: readonly string[]): string =>
    `These files hold a change that is in no Git commit yet:\n${listed(paths)}\nOnce it is committed, make the same ` +
    'call again.',
  ignored: (paths: readonly string[]): string =>
    'Taking the landing back would write over these files. Git ignores them, so no commit holds them, and nothing was ' +
    `changed:\n${listed(paths)}\nMove each to another place, or delete it. ${again}`,
  held: (path: string): string => `Another program holds ${path} open. Close it there. ${again}`,

  // How it was left
  unchanged: 'Every file is as it was before.',
  left: (paths: readonly string[]): string =>
    `Git stopped half way, and these files could not be put back:\n${listed(paths)}\nClose the programs that have ` +
    'them open. Delete each one that git status calls untracked, and for each other one run ' +
    `git --literal-pathspecs restore --source=HEAD --staged --worktree -- <path>. ${again}`,
  notAborted: (words: string): string =>
    `Git could not end the undo it had begun:\n${workTexts.quote(words)}\nClose the programs that have files of the ` +
    `project open, and run git revert --abort. ${again}`,

  /** Beside an undo that went through. */
  stillThere: (paths: readonly string[]): string =>
    'Another program held these files open, so they are still there, though they are no longer part of the project. ' +
    `Close them and delete them:\n${listed(paths)}`,
}
