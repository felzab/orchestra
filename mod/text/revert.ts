/** Why Git did not take a landing back, and how everything was left. What stops a merge too stands in merge.ts. */
export const revertTexts = {
  notHeld:
    'The Git branch checked out here does not hold what this landing changed, so there was nothing to take back.',
  unchanged: 'Every file is as it was before.',
  /** The message of the commit that takes several back, as `git revert` words that of one. `subject` is the oldest's. */
  message: (subject: string, commits: readonly string[]): string =>
    `Revert "${subject}"\n\n${commits.map((commit) => `This reverts commit ${commit}.`).join('\n')}`,
}
