/** Why a landing that was cut short before does not go on by itself. */
const listed = (paths: readonly string[]): string => paths.map((path) => `- ${path}`).join('\n')

export const landAgainTexts = {
  undone: (name: string, landing: string, undo: string): string =>
    `The work of ${name} landed as ${landing} and was taken back by ${undo}. Git still counts it as merged, so landing the ` +
    'branch now would bring only what was committed since. Nothing was changed. To have that work again, type ' +
    `/orchestra:do undo landing=${undo} and make the same call again. To leave it out, have ${name} merge the session's ` +
    'Git branch into its own first, then make the same call.',
  notHeld: (name: string, landing: string): string =>
    `The work of ${name} landed as ${landing}, but the session's Git branch does not hold that commit, and the branch of ` +
    `${name} is gone. Nothing was changed. git merge --no-ff ${landing} would bring it back.`,
  /** `beside` are the staged files that are not the landing's, `changed` those of the landing that hold something else. */
  staged: (folder: string, branch: string, beside: readonly string[], changed: readonly string[]): string =>
    [
      `The files of this landing are marked for the next Git commit (staged) in ${folder}, probably by an earlier try that ` +
        'was cut off. Something else stands there with them, so nothing was changed.',
      ...(beside.length === 0
        ? []
        : [
            'These do not belong to the landing. Run git --literal-pathspecs restore --staged -- <path> for each, which ' +
              `leaves the file on the disk as it is:\n${listed(beside)}`,
          ]),
      ...(changed.length === 0
        ? []
        : [
            'These belong to it and hold another change. Copy what you want to keep to another place, then run ' +
              `git --literal-pathspecs checkout ${branch} -- <path> for each:\n${listed(changed)}`,
          ]),
      'Then make the same call again, which clears the rest.',
    ].join('\n\n'),
  stepLeft: (tree: string, paths: readonly string[]): string =>
    `One of the project's steps left these files uncommitted in ${tree} when an earlier landing was cut off or a Git hook ` +
    `refused their commit:\n${listed(paths)}\nNothing was landed. Clear them there: run git reset, then git status, which ` +
    'shows a new file as untracked. Delete each of those, and run git --literal-pathspecs checkout -- <path> for each ' +
    'other one. Then make the same call again, which runs the steps anew.',
}
