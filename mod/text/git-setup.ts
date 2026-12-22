// What is said of git where orchestra sets it up in a folder.

export const gitSetUpTexts = {
  /** The message of the first commit. */
  firstCommit: 'The folder as it was',
  done: 'I set up Git in this folder and made one Git commit of it as it was. None of its files was changed.',
  /** Each path stands in quotes, so that a line break in a name words no line of its own. */
  leftOut: (paths: readonly string[]): string =>
    'These files are in no Git commit, since they may hold a secret or may be closed to Claude by your rules. So ' +
    `orchestra cannot bring back an earlier version of them:\n${paths.map((path) => `- ${JSON.stringify(path)}`).join('\n')}`,
  held: (path: string): string =>
    `Git could not read ${JSON.stringify(path)}, since another program holds it open or this account may not read it. So ` +
    'the first Git commit was not made. Close the file where it is open.',
}
