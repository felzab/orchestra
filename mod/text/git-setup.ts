// What is said of git where orchestra sets it up in a folder. Claude reads it, and tells the person of it.

export const gitSetUpTexts = {
  /** The message of the first commit. */
  firstCommit: 'The folder as it was',
  done:
    'I set up Git in this folder. Git keeps the versions of your files from now on, so that a step can be taken back. ' +
    'The first version, a Git commit, holds the folder as it was. None of your files was changed. For Claude: the folder ' +
    'is on the Git branch `main`. Build there and make no other branch.',
  /** Each path stands in quotes, so that a line break in a name words no line of its own. */
  leftOut: (paths: readonly string[]): string =>
    'These files are in no Git commit, since they may hold a secret or may be closed to Claude by your rules. So ' +
    'orchestra cannot bring back an earlier version of them. The reply that ends this turn names each one to the person:\n' +
    paths.map((path) => `- ${JSON.stringify(path)}`).join('\n'),
  held: (path: string): string =>
    `Git could not read ${JSON.stringify(path)}, since another program holds it open or this account may not read it. So ` +
    'the first Git commit was not made. Close the file where it is open. If no program has it open, move it out of this ' +
    'folder.',
}
