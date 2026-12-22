// What is said where orchestra makes an agent's copy of the project itself, or makes one anew.

const unfinished = (path: string, reason: string): string =>
  `Git did not finish the agent's copy of the project at ${path} within ten minutes, or was stopped. What was ` +
  `reported: ${reason}`

/** How many files a sentence names. */
const named = 10

export const treeFallbackTexts = {
  /** Why there is none, for the coordinator. Where git itself refuses, its own words stand in place of these. */
  gitMissing: 'Git could not be started, so the agent got no copy of the project.',
  cutOff: 'Git names more than orchestra can read.',
  unfinished,
  /** A message after it would find the folder and set the agent to work in it. */
  unfinishedAgain: (path: string, reason: string): string =>
    `${unfinished(path, reason)}\nDelete that folder, then send the message again.`,
  elsewhere: (branch: string, path: string): string =>
    `The agent's copy of the project is gone. Git cannot make it again while the folder ${path} stands on the agent's ` +
    `branch ${branch}: switch that folder to another branch in Git, then send the message again.`,
  otherBranch: (other: string, branch: string): string =>
    `The agent's copy of the project is gone. It stood on the Git branch ${other} and not on the agent's own, ` +
    `${branch}, so orchestra does not make it again: order a successor that goes on from ${other}.`,
  noBranch: (commit: string): string =>
    `The agent's copy of the project is gone. It stood on the Git commit ${commit}, which no branch holds, and Git would ` +
    `lose that commit with a new copy: keep it by \`git branch <a new name> ${commit}\`, then send the message again.`,

  /** What the coordinator reads where the agent could not go on. `reason` is one of these sentences, or Git's own words. */
  notContinued: (name: string, reason: string): string => `The message to ${name} did not start it again. ${reason}`,

  /** What the agent reads at the start of its turn. */
  again: (branch: string): string =>
    `Your copy of the project was gone, so orchestra made it again from your branch ${branch}. It holds what you ` +
    'committed there, and nothing that you had not committed.',
  anew: (branch: string): string =>
    'Your copy of the project is new. Your earlier work has landed or was removed, and its copy and its branch went with ' +
    `it. This copy starts at the commit the session stands on now, on a new branch ${branch}: read a file again before ` +
    'you build on what you knew of it.',
  /** `paths` are those that could not be copied. */
  notCopied: (paths: readonly string[]): string =>
    'These files that .worktreeinclude names could not be copied into your copy of the project: ' +
    `${paths.slice(0, named).join(', ')}${paths.length > named ? ` and ${String(paths.length - named)} more` : ''}.`,
  noneCopied: (reason: string): string =>
    `The files that .worktreeinclude names could not be copied into your copy of the project: ${reason}`,
}
