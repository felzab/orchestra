// What is said of an agent's copy of the project that was not removed, or not whole.
import { workTexts } from './work.ts'

/** Why a copy stays as it was, each a sentence behind that of `stays`. */
export const treeReasons = {
  runs: 'Its agent runs, or waits for work it started.',
  /** `reason` may be empty. */
  locked: (reason: string): string =>
    `Somebody locked it with git worktree lock${reason === '' ? ' and gave no reason' : `, for this reason: ${reason}`}. ` +
    'Once git worktree unlock has opened it, orchestra can remove it.',
  /** `reason` is `null` where the folder was not there for Claude Code. */
  unlisted: (path: string, reason: string | null): string =>
    `The folder ${path} in it could not be looked through for links, which Git would follow` +
    (reason === null ? '.' : `: ${reason}.`),
  /** What Git or Claude Code said where one of them failed. */
  failed: (words: string): string => `This went wrong:\n${workTexts.quote(words.trim())}`,
}

export const treeTexts = {
  stays: (path: string, reason: string): string =>
    `Orchestra did not remove the agent's copy of the project at ${path}. ${reason}`,
  /** `words` is what Git said, or `null` where it had forgotten the folder before. */
  folderLeft: (path: string, words: string | null): string =>
    `The folder ${path} of an agent's copy of the project is still there, and Git no longer knows it. ` +
    'Close the programs that use it and look whether it holds anything you need; then tell Claude to delete it.' +
    (words === null ? '' : ` Git said:\n${workTexts.quote(words.trim())}`),
  branchLeft: (branch: string, words: string): string =>
    `The agent's Git branch ${branch} stays, since Git did not allow it to go. It said:\n${workTexts.quote(words.trim())}`,
}
