// What `discard` answers, and `end` where it gives a runner's work up.

const unchanged = 'Nothing was given up.'

export const discardTexts = {
  // Why nothing is given up
  noSession: `No session of a work is open in this conversation. ${unchanged} Call "begin": it goes on with a session that is open, or says how the operation "open" begins one.`,
  noAgent: `No agent of this name has started in this work. ${unchanged} Give the name as the agent's order has it.`,
  /** `told` is the sentence on the file. */
  unread: (told: string): string => `${told} So the agent counts as running. ${unchanged}`,
  nothing: (name: string): string =>
    `No copy of the project and no Git branch is known for ${name}, or both are gone. ${unchanged}`,
  runs: (name: string): string =>
    `${name} still runs, and its copy of the project stays as it is. ${unchanged} Make the same call once it has ended.`,

  // Where it does not come to its end
  /** `told` is the sentence on why the line of the log was not written. */
  unlogged: (name: string, told: string): string =>
    `${told} So ${name}'s copy of the project was not removed, and its work counts as not given up yet. The same call goes on from there.`,
  /** `why` says what stays, the tree or a part of it, and why. */
  treeStays: (name: string, why: string): string =>
    `The work of ${name} is given up, but its copy of the project could not be removed whole. ${why}`,

  // What became of it
  givenUp: (name: string): string => `The work of ${name} is given up, and its copy of the project is removed.`,
  kept: (branches: readonly { readonly branch: string; readonly tip: string }[]): string =>
    'What it left is kept in Git and is deleted some days after this session has ended, seven unless the setting `keepWorkingFilesDays` says otherwise:\n' +
    branches.map(({ branch, tip }) => `- the branch "${branch}", which ends at the commit ${tip}`).join('\n'),
  /** In place of both, also behind a landing, whose work stays. */
  noneKept: (name: string): string =>
    `The copy of the project that ${name} worked in is removed. It held nothing that is not on the session's Git branch too.`,
}

/** The names of the steps, as the answer gives them where one breaks. */
export const discardSteps = {
  readAgent: "read the agent's record",
  keep: 'keep in Git what the agent left',
  record: "note that the agent's work is given up",
  remove: "remove the agent's tree, whose work is kept in Git",
}
