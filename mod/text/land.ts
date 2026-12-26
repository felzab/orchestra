/** What `land` answers. Each text that ends a call says what is left as it was, and what to do. */
import { mergeApart } from './land-again.ts'
import { mostNamed } from './land-steps.ts'

const listed = (lines: readonly string[]): string => lines.map((line) => `- ${line}`).join('\n')

/** The first of the paths and how many more there are. */
const listedPaths = (paths: readonly string[]): string =>
  listed(paths.slice(0, mostNamed)) +
  (paths.length > mostNamed ? `\n- and ${String(paths.length - mostNamed)} more` : '')

const isLeft = "Nothing was changed on the session's branch."

export const landTexts = {
  // Why nothing lands
  noAgent: `No agent of this name has started in this work, so nothing was landed. Give the name as the agent's order has it.`,
  /** `told` is the sentence on the agent's record. */
  recordUnread: (told: string): string => `${told} So the agent counts as running, and nothing was landed.`,
  noTree: (name: string): string =>
    `${name} worked without a tree and a branch of its own, so it has nothing that could land.`,
  onlyDrafts: (name: string, item: string): string =>
    `${name} made drafts in the work's folder, which go into no Git commit, so nothing lands. ${item} is done once the person has ` +
    `approved them: prove each of its requirements with \`prove\`, as a proof of the kind "look" that names their ruling.`,
  runs: (name: string): string =>
    `${name} still runs, so its work was not landed and its tree stays as it is. Land it once it has reported.`,
  /** `reason` is what the report was sent back for. */
  sentBack: (name: string, reason: string | null): string =>
    `The last report of ${name} was sent back${reason === null ? '' : `, for this reason: ${JSON.stringify(reason)}`}. Nothing landed. Have it go ` +
    'on by a message that says what is missing, or judge the report anew with `judge` where the work is right after all, and make the same call.',
  noWriter: (name: string): string =>
    `${name} is no writer, and only a writer's work lands. Nothing landed. Give up what it left with the operation "discard".`,
  /** `told` is the sentence on a file that could not be read. */
  unread: (told: string): string => `${told} Nothing landed.`,
  branchGone: (name: string, branch: string): string =>
    `The branch "${branch}" of ${name} is gone, and no landing of it was found. ${isLeft}`,
  treeGone: (name: string, tree: string, branch: string): string =>
    `The folder ${tree}, where ${name} had its own copy of the project, is gone or is no Git checkout any more. What ` +
    `${name} committed is safe on the Git branch "${branch}"; what it had not committed may be lost. Nothing landed. ` +
    `Call "brief" with after="${name}" and name the branch in its notes: the agent it orders goes on from there.`,
  otherBranch: (name: string, tree: string, at: string | null, recorded: string): string =>
    `${name}'s copy of the project in ${tree} has ${at === null ? 'no Git branch' : `the Git branch "${at}"`} checked ` +
    `out, but its work is expected on "${recorded}". Nothing landed. Bring its commits onto "${recorded}", check that ` +
    'branch out there and make the same call.',
  nothingToLand: (name: string): string =>
    `${name} has committed nothing beyond where its tree began, and nothing is uncommitted there. There is nothing to land.`,
  isInAlready: (name: string, branch: string): string =>
    `Everything ${name} committed is on the Git branch "${branch}" already, so there is nothing to land.`,
  /** `earlier` is the branch of another session, or a commit of it, on which the agent's work stands. */
  onEarlier: (name: string, branch: string, earlier: string, sessionBranch: string): string =>
    `${name} worked on top of an earlier session's work, which Git holds as "${earlier}", and Git does not find all of ` +
    `that work in "${sessionBranch}". Landing ${name} would bring it in too, so nothing landed. Look how much of it is ` +
    'there, since work that came in as one squashed commit and was changed since is not found by Git either. For what is ' +
    `missing ask the person whether it belongs there.\n\nIf it belongs there, ${mergeApart(sessionBranch, earlier)} Then ` +
    'make the same call again. Where all of it was there already, add -s ours to that git merge, which keeps every file as ' +
    `"${sessionBranch}" has it. Where a part was, make two merges in that folder: with -s ours the last commit that came ` +
    `in, which for a pull request is its last one, and then "${earlier}" without -s ours.\n\nIf what is missing does not ` +
    `belong there, give up ${name} with "discard", and each agent whose work it took up; their commits stay on their Git ` +
    'branches for some days. ' +
    'Then order another agent for this with "brief", without "after", and write into its notes that it takes over those ' +
    `commits, and nothing else, by git cherry-pick --no-merges ${earlier}..${branch} ^${sessionBranch}.`,
  /** The session's branch holds that work by other commits, so nobody has to be asked. */
  onSquashed: (name: string, earlier: string, sessionBranch: string): string =>
    `${name} worked on top of an earlier session's work, which Git holds as "${earlier}". "${sessionBranch}" holds the same ` +
    `work in other commits, as after a squashed merge. Git cannot tell that, and would leave out of this landing what ` +
    `${name} took out of that work, so nothing landed. No question to the person is needed: ` +
    `${mergeApart(sessionBranch, earlier)} Then make the same call again.`,
  uncommitted: (name: string, tree: string, paths: readonly string[]): string =>
    `${name} left changes in its copy of the project, ${tree}, that are not committed in Git, so nothing landed:\n` +
    `${listedPaths(paths)}\nHave them committed or taken away there, and make the same call.`,
  moved: (branch: string): string =>
    `The Git branch "${branch}" got another commit while the landing was prepared, so nothing landed. Make the same ` +
    'call again; it starts from the new commit.',

  // What waits while a landing runs
  /** What the sender of a message reads that would have started the agent, be it the coordinator or another agent. */
  held: (name: string): string =>
    `The work of ${name} is being merged with Git at this moment, so ${name} is not started and this message was not ` +
    'delivered. Send it again in some minutes. Where that fails, the work has landed and the copy of the project that ' +
    `${name} had is gone: the coordinator then calls "brief" with after="${name}" and puts the message into its notes.`,
  /** What the person is shown at the same moment, since they may have typed the message to the agent themselves. */
  heldForPerson: (name: string): string =>
    `A message to ${name} was not delivered, because its finished work is being merged into your project with Git right ` +
    'now. If you typed it, write it to Claude here in the main conversation instead, and Claude passes it on. If you ' +
    'typed nothing, you need do nothing.',

  // What landed
  landed: (name: string, branch: string, commit: string): string =>
    `The work of ${name} is in your project now: it was merged into the Git branch "${branch}" as the commit ${commit}.`,
  landedBefore: (name: string, branch: string, commit: string): string =>
    `The work of ${name} was merged into the Git branch "${branch}" earlier, as the commit ${commit}. It was not merged again.`,
  ofOther:
    'It came in with the landing of another agent, so the log names that one alone. Where its line is still missing, land that agent once more.',
  stepsUnknown:
    "The log did not hold this landing yet and was completed now. Which of the project's steps ran, and how they ended, was not kept.",
  undeclared: (item: string, paths: readonly string[]): string =>
    `It also changed these files, which the plan does not name for ${item}:\n${listedPaths(paths)}`,
  /** For an item with flows that somebody was sent to try out before the change was made. */
  tryAgain: (item: string): string =>
    `Whoever was sent to try ${item} out had a state without this change before them. Where it touches a flow of ${item}, ` +
    `call \`review\` with the stage \`exercise\`, the item ${item} and that flow as "flow", once their report is accepted. ` +
    `Whoever tried ${item} out and reads this repair by \`review\` with "fix" has tried it again, so then send nobody else.`,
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
