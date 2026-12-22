/** Why a landing that was cut short before does not go on by itself. */
const listed = (paths: readonly string[]): string => paths.map((path) => `- ${path}`).join('\n')

export const landAgainTexts = {
  undone: (name: string, landing: string, undo: string): string =>
    `Work on the branch of ${name} landed as ${landing} and was taken back by ${undo}. Git counts it as merged all the ` +
    `same, so it would bring only what was committed since. Nothing was changed. /orchestra:do undo landing=${undo} gives the work ` +
    'back; then make the same call again.',
  /** A merge cut off in a hook looks like this, and so does a change of the person's in every file of the landing. */
  staged: (folder: string, paths: readonly string[]): string =>
    `Every file of this landing is marked for the next Git commit (staged) in ${folder} already. An earlier try that was ` +
    'cut off leaves them so, but what is marked is not that landing alone, so nothing was changed. Commit what is yours of ' +
    `it by git commit -- <path>, then make the same call again, which clears the rest. Marked are:\n${listed(paths)}`,
  stepLeft: (tree: string, paths: readonly string[]): string =>
    `One of the project's steps left these files uncommitted in ${tree} when an earlier landing was cut off or a Git hook ` +
    `refused their commit:\n${listed(paths)}\nNothing was landed. Clear them there: run git reset, then ` +
    'git --literal-pathspecs checkout -- <path> for each changed file, and delete each new one. Then make the same call ' +
    'again, which runs the steps anew.',
}
