// What `open` says of the workspace of a session: why nothing is built in a folder, and what was made there.

/** Each path in quotes, so that a line break in a name words no line of its own. */
const listed = (paths: readonly string[]): string => paths.map((path) => `- ${JSON.stringify(path)}`).join('\n')

/** Why a file belongs in no commit, behind the words that say so. */
const reason = 'since they may hold a secret or your rules close them to Claude'

export const openWorkspaceTexts = {
  // Why nothing was opened
  synced: (service: string): string =>
    `${service} syncs this folder, and orchestra builds nothing in a folder that a service syncs. So nothing was ` +
    'opened, and nothing was changed. The project needs a folder that no service syncs; begin names a free one.',
  placeNeeded: (service: string): string =>
    `${service} may sync this folder, and orchestra builds nothing in a folder that a service syncs. So nothing was ` +
    'opened. Ask the person whether a service does. Where they say that none does, call open again with "place" at ' +
    '"stay"; where one does, the work needs another folder.',
  refusedPlace: (name: string): string =>
    `This folder is ${name}, where orchestra never sets up Git. So nothing was opened, and nothing was changed. The ` +
    'work needs a folder of its own.',
  /** `path` is where the repository stands whose top is this refused place, above the folder that was opened. */
  insideRefused: (name: string, path: string): string =>
    `The folder you opened belongs to a Git repository that covers ${name}, at ${path}. Orchestra would work on all of ` +
    'that, so nothing was opened, and nothing was changed. If the folder is a project of its own, it needs a Git ' +
    'repository of its own: run git init in it after the yes of the person. Then start a new session of Claude Code ' +
    'in that folder and type /orchestra:start.',
  gitMissing:
    'Git is not installed on this computer. Orchestra needs this program to build anything, since it keeps each ' +
    'version of your files with it. So nothing was opened, and nothing was changed. begin names the command that ' +
    'installs it. Then close Claude Code, start it again in this folder and type /orchestra:start.',
  tooMany:
    'So many files of this folder are in no Git commit that I cannot note them all down. Tell me which folders need ' +
    'not be kept, such as one of installed packages, and I will write them into a file named .gitignore, which tells ' +
    'Git to leave them out.',
  /** The last sentence keeps the dispatch from setting a full stop behind a command that git names. */
  notLooked: (why: string): string => `${why}\n\nSo nothing was opened, and nothing was changed.`,
  /** `keptOut` are the files no commit may take, and `halfStaged` those whose staged content is not the one on the disk. */
  firstCommitNeeded: (keptOut: readonly string[], halfStaged: readonly string[]): string =>
    [
      'The Git repository in this folder has no commit yet, and a session needs one to begin at. So nothing was opened, ' +
        'and nothing was changed. Make a first Git commit after the yes of the person, and open the work again.',
      ...(keptOut.length === 0 ? [] : [`Leave these files out of it, ${reason}:\n${listed(keptOut)}`]),
      ...(halfStaged.length === 0
        ? []
        : [
            'Git holds one version of these files ready for the commit, and the folder holds another. Ask the person ' +
              `which one is meant:\n${listed(halfStaged)}`,
          ]),
    ].join('\n\n'),

  // What was made
  keptOut: (paths: readonly string[]): string =>
    'Your changes that are in no Git commit yet were not touched. Never put these of them into a Git commit, ' +
    `${reason}:\n${listed(paths)}`,
  /** Git takes such a folder into the commit as a link to the last commit in it, and nothing else of it. */
  innerProjects: (paths: readonly string[]): string =>
    'These folders are Git projects of their own. The first commit here holds none of their files, and neither will an ' +
    `agent's copy of this folder. To change one of them, start Claude Code in it:\n${listed(paths)}`,
  /** Claude Code looks at a folder once, at the start of a session, and tells every agent what it found. */
  gitSince: 'This folder has Git since a moment ago; where Claude Code says that it has none, that is out of date.',
  newSessionNeeded:
    'This folder lies inside another Git repository that leaves it out, and this conversation still looks at that ' +
    'one. An agent started here would get a copy of the wrong project. Your work is kept: start a new session of ' +
    'Claude Code in this folder and type /orchestra:start there, and it goes on.',
  callAgain: 'Once that is put right, call open again with the same fields: it goes on from there.',
}
