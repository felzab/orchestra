/** The steps of the making of an agent's tree, as a fault names the one that broke. */
export const isolateSteps = {
  readRecord: "read the agent's record",
  exclude: "write the line that tells Git to leave the agents' own copies of the project off its list of changes",
  toCommit: "bring the agent's own copy of the project to the Git commit it is to read",
  noteTree: "write down in the log where the agent's own copy of the project lies",
}
