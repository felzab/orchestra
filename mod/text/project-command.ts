/** What stands in place of a command's output where it could not start. */
export const projectCommandTexts = {
  noShell:
    'The command did not run: on Windows it needs the bash of Git for Windows, and none was found. ' +
    'Install Git for Windows from https://git-scm.com/downloads/win, then run it again.',
  noFolder: (folder: string): string => `The command did not run: the folder ${folder} is not there.`,
  notStarted: (reason: string): string => `The command could not be started or followed to its end: ${reason}`,
}
