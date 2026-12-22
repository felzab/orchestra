/** What `land` answers. Each text that ends a call says what is left as it was, and what to do. */
const listed = (lines: readonly string[]): string => lines.map((line) => `- ${line}`).join('\n')

const isLeft = "Nothing was changed on the session's branch."

export const landTexts = {
  // Why nothing lands
  noAgent: `No agent of this name has started in this work, so nothing was landed. Give the name as the agent's order has it.`,
  /** `told` is the sentence on the agent's record. */
  recordUnread: (told: string): string => `${told} So the agent counts as running, and nothing was landed.`,
  noTree: (name: string): string =>
    `${name} worked without a tree and a branch of its own, so it has nothing that could land.`,
  runs: (name: string): string =>
    `${name} still runs, so its work was not landed and its tree stays as it is. Land it once it has reported.`,
  branchGone: (name: string, branch: string): string =>
    `The branch "${branch}" of ${name} is gone, and no landing of it was found. ${isLeft}`,
  treeGone: (name: string, tree: string, branch: string): string =>
    `The tree of ${name} at ${tree} is gone, or it is no checkout of its own any more. Its commits stand on the branch ` +
    `"${branch}". ${isLeft} A message to ${name} makes its tree anew on that branch, and then the same call goes on. ` +
    `Where the message fails, order a successor by the operation "brief" and name the branch in its notes.`,
  otherBranch: (name: string, tree: string, at: string | null, recorded: string): string =>
    `The tree of ${name} at ${tree} stands on ${at === null ? 'no branch' : `the branch "${at}"`}, and its record names ` +
    `"${recorded}". ${isLeft} Bring its commits onto "${recorded}", check that branch out there and make the same call.`,
  nothingToLand: (name: string): string =>
    `${name} has committed nothing beyond where its tree began, and nothing is uncommitted there. There is nothing to land.`,
  uncommitted: (name: string, tree: string, hasCommits: boolean, paths: readonly string[]): string =>
    `${hasCommits ? `${name} left changes uncommitted` : `${name} committed nothing and left changes`} in its tree at ` +
    `${tree}, so nothing was landed:\n${listed(paths)}\nHave them committed or taken away there, and make the same call.`,
  moved: (branch: string): string =>
    `The branch "${branch}" has moved while the landing was prepared, so nothing was landed on it. ` +
    'The same call begins with its new state.',

  // What landed
  landed: (name: string, branch: string, commit: string): string =>
    `The work of ${name} has landed on "${branch}" as ${commit}.`,
  landedBefore: (name: string, branch: string, commit: string): string =>
    `The work of ${name} had landed on "${branch}" already, as ${commit}. It was not merged again.`,
  ofOther:
    'It came in with the landing of another agent, so the log names that one alone. Where its line is still missing, land that agent once more.',
  stepsUnknown:
    "The call that landed it did not come to its end, so the log names none of the project's steps: their exit codes are not known.",
  undeclared: (item: string, paths: readonly string[]): string =>
    `These paths of it lie beyond what the item ${item} declares:\n${listed(paths)}`,
  steps: (steps: readonly { readonly command: string; readonly exitCode: number }[]): string =>
    `The project's steps that ran:\n${listed(steps.map(({ command, exitCode }) => `${command}: exit code ${String(exitCode)}`))}`,
}

/** The names of the steps, as the answer gives them where one breaks. */
export const landSteps = {
  askBars: "compare the conversation and the branch with the session's",
  readWork: "read the agent's record and its branch",
  findOpen: 'look for a landing that was cut short',
  lookAtTree: "look at the agent's tree",
  askChecks: 'ask the checks of a landing',
  mergeInTree: "merge the session's branch in the agent's tree",
  runSteps: "run the project's steps",
  mergeLast: "merge the agent's branch",
  record: 'record the landing, which stands already',
  clear: "remove the agent's tree and branch after the landing, which stands",
}
