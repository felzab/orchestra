// What is said where orchestra makes an agent's copy of the project itself, or makes one anew.

export const treeFallbackTexts = {
  /** Why there is none, for the coordinator. Where git itself refuses, its own words stand in place of these. */
  gitMissing: 'Git could not be started, so the agent got no copy of the project.',
  unfinished: (path: string, reason: string): string =>
    `Git did not finish the agent's copy of the project at ${path}: ${reason}`,
  elsewhere: (branch: string, path: string): string =>
    `The agent's copy of the project is gone, and it cannot be made again while ${path} has the agent's branch ` +
    `${branch} checked out: switch that folder to another branch, then send the message again.`,

  /** What the agent reads at the start of its turn. */
  again: (branch: string): string =>
    `Your copy of the project was gone, so orchestra made it again from your branch ${branch}. It holds what you ` +
    'committed there, and nothing that you had not committed.',
  anew: (branch: string): string =>
    'Your copy of the project is new. Your earlier work has landed or was removed, and its copy and its branch went with ' +
    `it. This copy starts at the commit the session stands on now, on a new branch ${branch}: read a file again before ` +
    'you build on what you knew of it.',
}
