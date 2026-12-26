// What is said of a copy of the project that was not removed, or not whole: an agent's, and one that readers read.
import { workTexts } from './work.ts'

const namesShown = 10

/** The first of the paths, and how many more there are: a folder nobody ignores can hold thousands. */
const listPaths = (paths: readonly string[]): string =>
  paths.slice(0, namesShown).join(', ') +
  (paths.length > namesShown ? ` and ${String(paths.length - namesShown)} more` : '')

/** Why a copy stays as it was, each a sentence behind that of `stays`. */
export const treeReasons = {
  runs: 'Its agent runs, or waits for work it started.',
  unknownAgent: (path: string): string => `Whether its agent runs is not known, since ${path} cannot be read.`,
  notItsOwn: (path: string, branch: string): string =>
    "The recorded place or Git branch is not this agent's own, or a link leads elsewhere. Orchestra removes only a copy " +
    `that itself lies at ${path}, on the Git branch ${branch}.`,
  /** `reason` may be empty. */
  locked: (reason: string): string =>
    `Somebody locked it with git worktree lock${reason === '' ? ' and gave no reason' : `, for this reason: ${reason}`}. ` +
    'Once git worktree unlock has opened it, orchestra can remove it.',
  changed: (paths: readonly string[]): string => `It holds changes that are in no Git commit: ${listPaths(paths)}.`,
  otherBranch: (branch: string): string => `It stands on the Git branch ${branch}, which is not its agent's own.`,
  onNoBranch: (commit: string): string => `It stands on the Git commit ${commit}, which no branch holds.`,
  notLanded: (branch: string): string => `No branch of the session holds the last commit of its Git branch ${branch}.`,
  submodule: (path: string): string =>
    `The Git submodule ${path} in it holds a change, or a commit that is in no other copy of it.`,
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
  /** The copy itself is gone already. */
  branchNotLanded: (branch: string): string =>
    `The agent's Git branch ${branch} stays, since no branch of the session holds its last commit.`,
  branchMoved: (branch: string): string =>
    `The agent's Git branch ${branch} stays, since a commit came to it in the meantime.`,
  branchLeft: (branch: string, words: string): string =>
    `The agent's Git branch ${branch} stays, since Git did not allow it to go. It said:\n${workTexts.quote(words.trim())}`,
}

/** The same of the copy that the readers of a stage of the review read. Its place goes with the session's working files. */
export const stageTreeTexts = {
  stays: (path: string, reason: string): string =>
    `Orchestra did not remove the copy of the project that the reviewers read, at ${path}. ${reason}`,
  folderLeft: (path: string, words: string | null): string =>
    `Something is still left in the folder ${path}, in which the reviewers read. Git no longer knows it, and orchestra ` +
    "deletes it with the session's other working files." +
    (words === null ? '' : ` Git said:\n${workTexts.quote(words.trim())}`),
  notListed: (path: string): string =>
    `Git does not know the folder ${path} as a copy of the project, so orchestra has not deleted it. It lies among the ` +
    "session's working files, which orchestra deletes some days after the session's end. Move out before then what you " +
    'want to keep.',
}
