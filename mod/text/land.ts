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
  noWriter: (name: string): string =>
    `${name} is no writer, and only a writer's work lands. Nothing landed. Give up what it left with the operation "discard".`,
  /** `told` is the sentence on a file that could not be read. */
  unread: (told: string): string => `${told} Nothing landed.`,
  branchGone: (name: string, branch: string): string =>
    `The branch "${branch}" of ${name} is gone, and no landing of it was found. ${isLeft}`,
  treeGone: (name: string, tree: string, branch: string): string =>
    `The folder ${tree}, where ${name} had its own copy of the project, is gone or is no Git checkout any more. What ` +
    `${name} committed is safe on the Git branch "${branch}"; what it had not committed may be lost. Nothing landed. ` +
    `A message to ${name} makes the copy anew; then make the same call. Where the message fails, call "brief" with ` +
    `after="${name}" and name the branch in its notes.`,
  otherBranch: (name: string, tree: string, at: string | null, recorded: string): string =>
    `${name}'s copy of the project in ${tree} has ${at === null ? 'no Git branch' : `the Git branch "${at}"`} checked ` +
    `out, but its work is expected on "${recorded}". Nothing landed. Bring its commits onto "${recorded}", check that ` +
    'branch out there and make the same call.',
  nothingToLand: (name: string): string =>
    `${name} has committed nothing beyond where its tree began, and nothing is uncommitted there. There is nothing to land.`,
  isInAlready: (name: string, branch: string): string =>
    `Everything ${name} committed is on the Git branch "${branch}" already, so there is nothing to land.`,
  uncommitted: (name: string, tree: string, paths: readonly string[]): string =>
    `${name} left changes in its copy of the project, ${tree}, that are not committed in Git, so nothing landed:\n` +
    `${listed(paths)}\nHave them committed or taken away there, and make the same call.`,
  moved: (branch: string): string =>
    `The Git branch "${branch}" got another commit while the landing was prepared, so nothing landed. Make the same ` +
    'call again; it starts from the new commit.',

  // What waits while a landing runs
  /** What the sender of a message reads that would have started the agent, be it the coordinator or another agent. */
  held: (name: string): string =>
    `The work of ${name} is being landed at this moment, so ${name} is not started and this message was not ` +
    'delivered: send it again once the landing has ended, which can take some minutes.',
  /** What the person is shown at the same moment, since they may have typed the message to the agent themselves. */
  heldForPerson: (name: string): string =>
    `A message to ${name} was not delivered, since the work of ${name} is being landed at this moment. If you typed it, ` +
    'type it again once the landing is done.',
  /** `kept` names each message a file keeps. `hasUnkept` is whether one was held besides that no file keeps. */
  waited: (name: string, kept: readonly string[], hasUnkept: boolean): string =>
    `While the work of ${name} was being landed, orchestra held back what would have started ${name}. That is over now, ` +
    `so send again what still counts:\n` +
    listed([
      ...kept,
      ...(hasUnkept
        ? [
            `A message to ${name} that orchestra kept no copy of, as of one from another agent or from the person. ` +
              'Whoever sent it was told to send it again.',
          ]
        : []),
    ]),
  /** The evidence with which the entry of a message that no file keeps is closed. */
  namedAtEnd: 'Named to the coordinator as the landing ended.',
  heldUnread: (name: string, told: string): string =>
    `Whether a message to ${name} was held back during the landing could not be read; "status" names what waits. ${told}`,

  // What landed
  landed: (name: string, branch: string, commit: string): string =>
    `The work of ${name} has landed on "${branch}" as ${commit}.`,
  landedBefore: (name: string, branch: string, commit: string): string =>
    `The work of ${name} had landed on "${branch}" already, as ${commit}. It was not merged again.`,
  ofOther:
    'It came in with the landing of another agent, so the log names that one alone. Where its line is still missing, land that agent once more.',
  stepsUnknown:
    "The log did not hold this landing yet and was completed now. Which of the project's steps ran, and how they ended, was not kept.",
  undeclared: (item: string, paths: readonly string[]): string =>
    `It also changed these files, which the plan does not name for ${item}:\n${listed(paths)}`,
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
  nameHeld: 'name what waited for the end of the landing',
}
