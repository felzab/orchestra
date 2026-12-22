// What `discard` answers, and `end` where it gives a runner's work up.

const unchanged = 'Nothing was given up.'

export const discardTexts = {
  // Why nothing is given up
  noSession: `No session of a work is open in this conversation. ${unchanged} Go on with a work by the operation "begin".`,
  noAgent: `No agent of this name has started in this work. ${unchanged} Give the name as the agent's order has it.`,
  /** `told` is the sentence on the file. */
  unread: (told: string): string => `${told} So the agent counts as running. ${unchanged}`,
  nothing: (name: string): string =>
    `${name} has neither a tree nor a Git branch of its own, or both are gone. ${unchanged}`,
  runs: (name: string): string =>
    `${name} still runs, and its tree stays as it is. ${unchanged} Make the same call once it has ended.`,

  // Where it does not come to its end
  /** `told` is the sentence on why the line of the log was not written. */
  unlogged: (name: string, told: string): string =>
    `${told} So the tree of ${name} was not removed, and its work counts as not given up yet. The same call goes on from there.`,
  /** `why` says what stays, the tree or a part of it, and why. */
  treeStays: (name: string, why: string): string =>
    `The work of ${name} is given up, but its tree could not be removed whole. ${why}`,

  // What became of it
  givenUp: (name: string): string => `The work of ${name} is given up, and its tree is gone.`,
  kept: (branches: readonly { readonly branch: string; readonly tip: string }[]): string =>
    `What it left is kept in Git until the days of the setting \`keepWorkingFilesDays\` have passed since this session's end:\n` +
    branches.map(({ branch, tip }) => `- the branch "${branch}", which ends at the commit ${tip}`).join('\n'),
  noneKept: "It had left nothing that is not on the session's Git branch too.",
}

/** The names of the steps, as the answer gives them where one breaks. */
export const discardSteps = {
  readAgent: "read the agent's record",
  keep: 'keep in Git what the agent left',
  record: "note that the agent's work is given up",
  remove: "remove the agent's tree, whose work is kept in Git",
}
