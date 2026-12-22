/** What stands in place of a command's output, or behind it. */
export const projectCommandTexts = {
  noShell:
    "The project's command did not run. On Windows orchestra needs Git for Windows for it, and did not find it. " +
    'Install it from https://git-scm.com/downloads/win, close Claude Code and open it again, and then repeat this step.',
  noFolder: (folder: string): string => `The command did not run: the folder ${folder} is not there.`,
  notStarted: (reason: string): string => `The command could not be started or followed to its end: ${reason}`,
  /** The last line of a file that did not take all of the output. */
  goesOn: (path: string): string => `This goes on in ${path}.`,
  notKept: (path: string): string => `What it printed could not be kept in ${path}.`,
}
