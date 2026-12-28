// What a person reads of `remove` about the things outside orchestra's own two folders.
import { statePage } from './work.ts'

/** A command the person copies, marked so that its end shows between two sentences. The folder may hold a space. */
const inFolder = (folder: string, command: string): string => `\`git -C "${folder}" ${command}\``

/** Why the excluded line stays, each behind the line and its file. */
export const lineReasons = {
  changed: 'It no longer reads as orchestra wrote it, so it stays as it is.',
  treeStands:
    "It stays, since a copy of the project, which Git calls a worktree, still stands under .claude/worktrees/, and without the line Git would list that copy's folder as new. Once none stands there, you can delete the line.",
  otherWork: 'It stays, since another work uses this repository.',
  unknownWork: 'It stays, since the record of another work cannot be read, and that work may use this repository.',
  notAsked:
    'It stays, since orchestra could not find out whether a copy of the project, which Git calls a worktree, still stands under .claude/worktrees/.',
  notChangeable: (reason: string): string => `It stays, since the file cannot be changed: ${reason}.`,
}

/** What each new commit bears by a setting that orchestra wrote. */
export interface Borne {
  readonly key: 'user.name' | 'user.email'
  readonly value: string
}
const listBorne = (borne: readonly Borne[]): string =>
  borne.map(({ key, value }) => `${key === 'user.name' ? 'the name' : 'the mail address'} ${value}`).join(' and ')
const setOwn = (folder: string, borne: readonly Borne[]): string =>
  borne
    .map(({ key }) => inFolder(folder, `config ${key} "<your ${key === 'user.name' ? 'name' : 'mail address'}>"`))
    .join(' and then ')

/** The sentences on a lock, or none where there is none. Claude Code names the agent in the lock it sets. */
function lockedBy(folder: string, tree: string, reason: string | null): readonly string[] {
  if (reason === null) return []
  const why = reason.startsWith('claude agent')
    ? "Git holds it locked for an agent. If that agent's conversation is still open, leave the copy alone. Otherwise unlock it first:"
    : `Somebody locked it${reason === '' ? ' and gave no reason' : `, for this reason: ${reason}`}. Once nobody needs it any more, unlock it first:`
  return [`${why} ${inFolder(folder, `worktree unlock "${tree}"`)}.`]
}

export const outsideTexts = {
  line: (line: string, path: string): string =>
    `one line that orchestra wrote into Git's list of files to ignore: ${line} in ${path}`,
  lineTaken: (line: string, path: string): string => `The line ${line} was taken out of ${path}.`,
  lineHeld: (line: string, path: string): string =>
    `The line ${line} stays in ${path}, since another program holds that file or this account may not change it. You can delete the line yourself.`,

  repository: (folder: string, borne: readonly Borne[]): string =>
    'Orchestra set up Git here. It stays, since it holds every Git commit of this project. ' +
    'Whoever deletes this folder deletes all those commits.' +
    (borne.length === 0
      ? ''
      : ` Its Git commits bear ${listBorne(borne)}, and new ones will too until you set your own in Git: ${setOwn(folder, borne)}.`) +
    ' The file .git/info/exclude keeps each file named .env*, *.pem or ~$* out of Git; take such a line out if you want ' +
    'those files in it.',
  projectConfig:
    "It stays. It holds this project's settings for orchestra and nothing else. You can delete it if nobody uses orchestra in this project any more.",

  /** `links` is why nobody knows them where it is a text. `lock` is the reason of its lock, `null` where it has none. */
  tree: (
    folder: string,
    tree: string,
    {
      isOnNone,
      links,
      lock,
    }: {
      readonly isOnNone: boolean
      readonly links: readonly string[] | string
      readonly lock: string | null
    },
  ): string =>
    [
      'This copy of the project for an agent stays, and it may hold work that is in no Git commit.',
      ...(isOnNone
        ? [
            `Its last Git commit is on no branch and would be lost with it. To keep it: ${inFolder(tree, `branch worktree-${tree.split('/').at(-1) ?? ''}-detached`)}.`,
          ]
        : []),
      ...(typeof links === 'string'
        ? [`No command that deletes the copy is given here. ${links}`]
        : [
            ...(links.length === 0
              ? []
              : [
                  `This copy holds links, which are shortcuts to folders outside it. Delete each shortcut itself first and do not open it: on Windows the command below would otherwise empty the folder it leads to. The links: ${links.join(', ')}.`,
                ]),
            ...lockedBy(folder, tree, lock),
            // Windows ends a path at 260 signs otherwise, and the removal stops half way.
            `To delete the copy: \`git -c core.longpaths=true -C "${folder}" worktree remove "${tree}"\`. Or ask Claude to delete it for you. Git refuses while it holds new or changed files that are in no Git commit; look through those first. Files that Git ignores, such as .env, are deleted with the copy.`,
          ]),
    ].join(' '),
  /** It is not looked into, since Git answers nothing there before the repair. */
  copyMoved: (folder: string, tree: string, branch: string | null): string =>
    `Git no longer finds this copy of the project for an agent, since the project's folder was moved or renamed. The copy stays, and it may hold work that is in no Git commit. Before you delete anything here, tell Git where the copy lies: ${inFolder(folder, `worktree repair "${tree}"`)}. Typed again, /orchestra:remove then also says how to delete the copy${branch === null ? '' : ` and its Git branch ${branch}`}.`,
  branchName: (branch: string): string => `the Git branch ${branch}`,
  /** `bar` is the sentence on what stands on it, or empty. */
  branch: (folder: string, branch: string, bar: string): string =>
    `It holds the work in its Git commits. ${bar}If you want to keep that work and it is not in your main branch yet, switch to the main branch and merge it first: ${inFolder(folder, `merge ${branch}`)}. To delete the branch, and for good whatever of that work is on no other branch: ${inFolder(folder, `branch -D ${branch}`)}.`,
  copyAbove: 'Delete the copy of the project named above first. ',
  /** By `worktree prune` git would forget each other worktree too whose folder is out of reach. */
  copyGone: (folder: string, tree: string, lock: string | null): string =>
    [
      `Git lists it as open in the folder ${tree}, which is not there. If that folder lies on a drive that is not connected, leave it and the branch as they are.`,
      ...lockedBy(folder, tree, lock),
      `If the folder is gone for good, tell Git so first: ${inFolder(folder, `worktree remove "${tree}"`)}. `,
    ].join(' '),
  /** `base` is the branch it was made from, or `null` where nobody knows it or it is gone. */
  folderOn: (path: string, base: string | null): string =>
    `Your project's folder ${path} is on this branch now. Do not delete the folder, but switch it to another branch first${base === null ? '' : `: ${inFolder(path, `switch ${base}`)}`}. `,
  projectGone: (branches: readonly string[]): string =>
    `This folder is not there. If you moved or renamed the project, tell orchestra its new place before you delete anything here: ${statePage}#the-projects-folder-was-moved-or-renamed says how. This command then names each copy of the project and each Git branch that stays. Otherwise orchestra knows these Git branches alone, which stay in the project wherever it is: ${branches.join(', ')}.`,
  notAsked:
    'Git could not be asked here. If agents left copies of the project or Git branches in this folder, they stay and are not in this list.',

  notedIn: (path: string): string => `what orchestra noted in ${path}`,
  unreadable: (reason: string): string =>
    `This file cannot be read whole: ${reason}. So a Git branch, a copy of the project or anything else that only it names is not in this list.`,
  online: 'published pages, and what is on GitHub',
  onlineStays:
    'Pages, issues, comments, pull requests and the Git branches that were uploaded stay in your own accounts at Claude and on GitHub, and orchestra keeps no list of them.',
}
