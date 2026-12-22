/** Why a landing that was cut short before does not go on by itself. */
const listed = (paths: readonly string[]): string => paths.map((path) => `- ${path}`).join('\n')

/** How the coordinator merges by hand: apart, since a merge that fails in the person's folder can throw their changes away. */
export const mergeApart = (into: string, brought: string): string =>
  `make the merge in a folder of its own: run git worktree add --detach <new folder> ${into}, and in that folder git ` +
  `merge --no-ff --no-edit ${brought}, then git rev-parse HEAD, which prints the new commit. In the session's folder run ` +
  'git merge --ff-only --no-overwrite-ignore <that commit>, and then git worktree remove <new folder>.'

export const landAgainTexts = {
  undone: (name: string, landing: string, undo: string): string =>
    `The work of ${name} landed as ${landing} and was taken back by ${undo}. Git still counts it as merged, so landing the ` +
    'branch now would bring only what was committed since. Nothing was changed. To have that work again, type ' +
    `/orchestra:do undo landing=${undo} and make the same call again. To leave it out, have ${name} merge the session's ` +
    'Git branch into its own first, then make the same call.',
  /** The same once the branch is gone, which each landing takes away. */
  undoneAndGone: (name: string, landing: string, undo: string): string =>
    `The work of ${name} landed as ${landing} and was taken back by ${undo}. Its Git branch is gone, so nothing else of ` +
    `it can land. Nothing was changed. To have that work again, type /orchestra:do undo landing=${undo}, after which it ` +
    `stands in the project and needs no other call. To have it done another way, call "brief" with after="${name}".`,
  notHeld: (name: string, landing: string, sessionBranch: string): string =>
    `The work of ${name} landed as ${landing}, but the session's Git branch does not hold that commit, and the branch of ` +
    `${name} is gone. Nothing was changed. To bring that work back, ${mergeApart(sessionBranch, landing)}`,
  /** Behind the merge. `told` is the sentence on the fault. */
  cutOff: (name: string, landing: string, sessionBranch: string, told: string): string =>
    `The work of ${name} is merged into the Git branch "${sessionBranch}" as the commit ${landing}, and that stands. ` +
    `${told} What comes behind the merge, such as the line in the log or the removal of the agent's copy, may be missing. ` +
    'Merge nothing by hand. Make the same call again: it finds this landing and does the rest.',
  stepLeft: (tree: string, paths: readonly string[]): string =>
    `One of the project's steps left these files uncommitted in ${tree} when an earlier landing was cut off or a Git hook ` +
    `refused their commit:\n${listed(paths)}\nNothing was landed. Clear them there: run git reset, then git status, which ` +
    'shows a new file as untracked. Delete each of those, and run git --literal-pathspecs checkout -- <path> for each ' +
    'other one. Then make the same call again, which runs the steps anew.',
}
