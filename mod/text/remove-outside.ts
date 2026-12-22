// What a person reads of `remove` about the things outside orchestra's own two folders.

/** A command the person copies. The folder may hold a space. */
const inFolder = (folder: string, command: string): string => `git -C "${folder}" ${command}`

/** Why the excluded line stays, each behind the line and its file. */
export const lineReasons = {
  changed: 'It no longer reads as orchestra wrote it, so it stays as it is.',
  treeStands:
    "It stays, since a copy of the project for an agent still stands under .claude/worktrees/, and without the line Git would list that copy's folder as new. Once none stands there, you can delete the line.",
  otherWork: 'It stays, since another work uses this repository.',
  unknownWork: 'It stays, since the record of another work cannot be read, and that work may use this repository.',
  notAsked:
    'It stays, since Git could not be asked whether a copy of the project for an agent still stands under .claude/worktrees/.',
  notChangeable: (reason: string): string => `It stays, since the file cannot be changed: ${reason}.`,
}

export const outsideTexts = {
  line: (line: string, path: string): string => `the line ${line} in ${path}`,
  lineTaken: (line: string, path: string): string => `The line ${line} was taken out of ${path}.`,
  lineHeld: (line: string, path: string): string =>
    `The line ${line} stays in ${path}, since another program holds that file or this account may not change it. You can delete the line yourself.`,

  /** `inside` is what orchestra wrote into it: the settings, with the name each commit bears, and the excluded lines. */
  repository: (inside: readonly string[]): string =>
    'Orchestra set up Git here. It stays, since it holds every Git commit of this project' +
    (inside.length === 0 ? '. ' : `, and with it what orchestra wrote into it: ${inside.join(', ')}. `) +
    'Whoever deletes this folder deletes all those commits.',
  projectConfig: "It is the project's own file, so it stays. Delete it if the project is to work without its settings.",

  tree: (
    folder: string,
    tree: string,
    { isLocked, links }: { readonly isLocked: boolean; readonly links: readonly string[] },
  ): string =>
    'This copy of the project for an agent stays, and it may hold work that is in no Git commit. ' +
    (links.length === 0
      ? ''
      : `First take away each link in it, and nothing behind the link, since on Windows Git empties the folder a link leads to: ${links.join(', ')}. `) +
    (isLocked
      ? `Git holds it locked for an agent that was cut off. To unlock it first: ${inFolder(folder, `worktree unlock "${tree}"`)} `
      : '') +
    `To delete the copy: ${inFolder(folder, `worktree remove "${tree}"`)}`,
  branchName: (branch: string): string => `the Git branch ${branch}`,
  branch: (folder: string, branch: string, isCheckedOut: boolean): string =>
    'It stays with its commits. ' +
    (isCheckedOut
      ? 'A folder still stands on it: delete that copy, or switch the folder to another branch, first. '
      : '') +
    `To delete the branch: ${inFolder(folder, `branch -D ${branch}`)}`,
  notAsked:
    'Git could not be asked here, so the copies of the project and the branches that agents left are not named.',

  unreadable: (reason: string): string => `It cannot be read: ${reason}. So what orchestra noted there is not named.`,
  online: 'published pages, and issues, comments and pull requests on GitHub',
  onlineStays: 'They stay in your own accounts at Claude and on GitHub, and orchestra keeps no list of them.',
}
