/** What stands in place of a command's output, or behind it. */
export const projectCommandTexts = {
  noShell:
    'The command did not run: on Windows it needs the bash of Git for Windows, and none was found. ' +
    'Install Git for Windows from https://git-scm.com/downloads/win, then run it again.',
  noFolder: (folder: string): string => `The command did not run: the folder ${folder} is not there.`,
  notStarted: (reason: string): string => `The command could not be started or followed to its end: ${reason}`,
  /** The last line of a file that did not take all of the output. */
  goesOn: (path: string): string => `This goes on in ${path}.`,
  notKept: (path: string): string => `What it printed could not be kept in ${path}.`,
}
