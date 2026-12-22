// What `open` says of the workspace of a session: why nothing is built in a folder, and what was made there.

const listed = (paths: readonly string[]): string => paths.map((path) => `- ${path}`).join('\n')

export const openWorkspaceTexts = {
  // Why nothing was opened
  synced: (service: string): string =>
    `${service} syncs this folder, and orchestra builds nothing in a folder that a service syncs. So nothing was ` +
    'opened, and nothing was changed.',
  placeNeeded: (service: string): string =>
    `${service} may sync this folder, and orchestra builds nothing in a folder that a service syncs. So nothing was ` +
    'opened. Ask the person whether a service does. Where they say that none does, call open again with "place" at ' +
    '"stay"; where one does, the work needs another folder.',
  refusedPlace: (name: string): string =>
    `This folder is ${name}, where orchestra never sets up Git. So nothing was opened, and nothing was changed. The ` +
    'work needs a folder of its own.',
  gitMissing:
    'Git is missing on this computer, and a work of the kind "build" needs it. So nothing was opened, and nothing was ' +
    'changed. Once Git is installed, open the work again; begin names the command that installs it.',
  /** `keptOut` are the files no commit may take, and `halfStaged` those whose staged content is not the one on the disk. */
  firstCommitNeeded: (keptOut: readonly string[], halfStaged: readonly string[]): string =>
    [
      'The Git repository in this folder has no commit yet, and a session needs one to begin at. So nothing was opened, ' +
        'and nothing was changed. Make a first Git commit after the yes of the person, and open the work again.',
      ...(keptOut.length === 0 ? [] : [`These files belong in no Git commit:\n${listed(keptOut)}`]),
      ...(halfStaged.length === 0
        ? []
        : [
            `What is staged of these files is not what stands on the disk, so ask which of the two is meant:\n${listed(halfStaged)}`,
          ]),
    ].join('\n\n'),

  // What was made
  keptOut: (paths: readonly string[]): string =>
    `The changes that are in no Git commit yet stay as they are. These files among them belong in none:\n${listed(paths)}`,
  newSessionNeeded:
    'Another Git repository further up ignores this folder, and this conversation still looks at that one. So the work ' +
    'goes on in a new session of Claude Code in this folder: start one here and type /orchestra:start.',
  callAgain: 'Once that is put right, call open again with the same fields: it goes on from there.',
}
