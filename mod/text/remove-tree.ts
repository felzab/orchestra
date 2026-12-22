// What is said of an agent's copy of the project that was not removed, or not whole.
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
    `The one orchestra may remove for this agent lies at ${path}, on the Git branch ${branch}.`,
  changed: (paths: readonly string[]): string => `It holds changes that are in no Git commit: ${listPaths(paths)}.`,
  otherBranch: (branch: string): string => `It stands on the Git branch ${branch}, which is not its agent's own.`,
  onNoBranch: (commit: string): string => `It stands on the Git commit ${commit}, which no branch holds.`,
  notLanded: (branch: string): string => `Its Git branch ${branch} holds a commit that the session's branch does not.`,
  submodule: (path: string): string =>
    `The Git submodule ${path} in it holds a change, or a commit that is in no other copy of it.`,
  /** What Git or Claude Code said where one of them failed. */
  failed: (words: string): string => `This went wrong:\n${workTexts.quote(words.trim())}`,
}

export const treeTexts = {
  stays: (path: string, reason: string): string =>
    `Orchestra did not remove the agent's copy of the project at ${path}. ${reason}`,
  /** `words` is what Git said, or `null` where it had forgotten the folder before. */
  folderLeft: (path: string, words: string | null): string =>
    `The folder ${path} of an agent's copy of the project is still there, and Git no longer knows it. ` +
    'Close the programs that use it, look whether it holds anything you need, and delete it by hand.' +
    (words === null ? '' : ` Git said:\n${workTexts.quote(words.trim())}`),
  branchMoved: (branch: string): string =>
    `The agent's Git branch ${branch} stays, since a commit came to it in the meantime.`,
  branchLeft: (branch: string, words: string): string =>
    `The agent's Git branch ${branch} stays, since Git did not allow it to go. It said:\n${workTexts.quote(words.trim())}`,
  noGit: 'git could not be started',
}
