/** What `undo` asks and answers. Each text that ends a call says how things were left and what to do. */
const listed = (lines: readonly string[]): string => lines.map((line) => `- ${line}`).join('\n')

/** The call that takes this commit back. */
const undoCall = (commit: string): string => `/orchestra:do undo landing=${commit}`

export interface NamedCommit {
  readonly agent: string
  readonly commit: string
}

/** What the dialog names. `title` is of the plan's item, `null` where the landing has none. */
interface Asked extends NamedCommit {
  readonly title: string | null
  readonly work: string
  readonly branch: string
}

export const undoTexts = {
  /** Where the log lost the line that names it. */
  someAgent: 'an agent',
  landing:
    "The landing to take back, by its commit or its agent's name, or the commit of an undo, which gives the work " +
    'back. Without it, the last landing.',

  // Why nothing is taken back
  noWork: 'Orchestra has not finished any work in this folder yet, so there is nothing to take back.',
  /** `told` is the sentence on a file that could not be read. */
  unread: (told: string): string => `${told} Nothing was taken back.`,
  noBranch:
    'Git has no branch checked out in this folder, as in the middle of a rebase, so nothing was taken back. Finish or ' +
    'end what is open there and check a branch out. Then make the same call again.',
  nothingLanded: (work: string): string =>
    `Nothing has landed in the work "${work}", so there is nothing to take back.`,
  unknown: (work: string): string =>
    `No landing in the work "${work}" fits what you gave: neither an agent's name nor the beginning of one single Git ` +
    'commit. Nothing was taken back. Without "landing" the last one is taken back.',
  unfinished: ({ agent, commit }: NamedCommit): string =>
    `The work of ${agent} was merged as ${commit}, but its landing was cut off before it was written down, so nothing ` +
    `was taken back. /orchestra:do land agent=${agent} finishes it; then make the same call again. If that landing ` +
    `cannot be finished, tell Claude to take back the Git commit ${commit} by hand.`,
  already: ({ agent, commit }: NamedCommit, undo: string, isLast: boolean): string =>
    `${isLast ? 'The last landing' : 'This one'}, ${commit}, with the work of ${agent}, is taken back already, by the ` +
    `Git commit ${undo}. Nothing was taken back now. To turn that undo round, type ${undoCall(undo)}.`,
  /** The same for the commit of an undo. */
  backAlready: ({ agent }: NamedCommit, undo: string): string =>
    `The work of ${agent} was brought back already, by the Git commit ${undo}, which took its undo back. Nothing was ` +
    `changed now. To take the work back again, type ${undoCall(undo)}.`,
  notTakenBack: ({ agent, commit }: NamedCommit): string =>
    `The work of ${agent}, landed as ${commit}, was not taken back.`,
  notBroughtBack: ({ agent, commit }: NamedCommit): string =>
    `The work of ${agent} was not brought back. Its undo, the Git commit ${commit}, still stands.`,
  conflict: (paths: readonly string[]): string =>
    `A later change stands on the same or on neighbouring lines in these files:\n${listed(paths)}\n` +
    'Every file is as it was before.',
  later: (landings: readonly NamedCommit[]): string =>
    'Later landings changed these files too, and can be taken back first, the newest first:\n' +
    listed(landings.map(({ agent, commit }) => `the work of ${agent}, by ${undoCall(commit)}`)),
  /** For the person who typed the command. */
  tellClaude: 'You can tell Claude which of the changes to keep.',
  /** The same behind every other reason, whose text tells Claude what to do. */
  claudeCan: (isBack: boolean): string =>
    `You can tell Claude to put this right and then to ${isBack ? 'bring the work back' : 'take the work back'}.`,
  /** For Claude, who made the call. */
  askPerson: 'Ask the person which of the changes to keep, and make that change by hand.',

  // The dialog, where no session is open
  question: ({ agent, commit, title, work, branch }: Asked, isBack: boolean): string => {
    const what = title === null ? `the work of ${agent} in "${work}"` : `"${title}"`
    const its = title === null ? 'It was' : `It is the work of ${agent} in "${work}",`
    const how = isBack ? `taken back by the Git commit ${commit}` : `landed as the Git commit ${commit}`
    return (
      `${isBack ? `Bring ${what} back into your project?` : `Take ${what} out of your project again?`} ${its} ${how}. ` +
      `This makes a new Git commit on the Git branch "${branch}". Your other files stay as they are.`
    )
  },
  yes: (isBack: boolean): string => (isBack ? 'Bring it back' : 'Take it back'),
  no: 'Change nothing',
  saidNo: 'Nothing was changed.',
  unanswered: (question: string): string =>
    `This question got no answer, so nothing was changed: ${question} If you saw no question, Claude Code is in ` +
    "don't-ask mode or nobody can be asked here.",
  changedMeanwhile:
    'Something changed here while the question stood open: the last landing, the Git branch or the open session. ' +
    'Nothing was taken back. Make the same call again to be asked anew.',

  // What was done
  undone: ({ agent, commit }: NamedCommit, revert: string): string =>
    `The work of ${agent}, landed as ${commit}, was taken back by the new Git commit ${revert}. To have it again, type ` +
    `${undoCall(revert)}.`,
  back: ({ agent, commit }: NamedCommit, revert: string): string =>
    `The work of ${agent}, landed as ${commit}, is back, by the new Git commit ${revert}. To take it back again, type ` +
    `${undoCall(revert)}.`,
  caughtUp: ({ agent, commit }: NamedCommit, revert: string, isBack: boolean): string =>
    isBack
      ? `The Git commit ${revert} had brought the work of ${agent} back, and that was not written down.`
      : `The Git commit ${revert} had taken back ${commit}, with the work of ${agent}, and that was not written down.`,
  partBroke: (part: string, told: string): string => `The part "${part}" of the undo did not finish. ${told}`,
  notNoted: (revert: string): string =>
    `The Git commit ${revert} stands, and what is missing in the plan or the log is made good by the next ` +
    '/orchestra:do undo.',
}

/** The names of the steps, as the answer gives them where one breaks. */
export const undoSteps = {
  find: 'find the landing to take back',
  revert: 'take the landing back with Git',
  note: 'write the undo into the plan and the log',
}

/** The work of `undo` without the program, one step an entry, before the line every recipe ends with. */
export const undoByHand = [
  "Find the landing: the last line of the kind landed in the work's folder log holds it as commit, with its agent and its item. A landing that byhand.md names later than that line is the last one.",
  'Run git log and look for a later commit that says "This reverts commit" and that name: then it is taken back already.',
  "In the session's checkout run git worktree add --detach <a new folder outside the project>, and in that folder git revert --no-edit -m 1 <the landing>, without -m 1 where the commit has one parent, as an undo has. At a conflict ask the person which change to keep, settle it there and run git -c core.editor=true revert --continue.",
  "Note the commit git rev-parse HEAD names in that folder. In the session's checkout run git merge --ff-only --no-overwrite-ignore <that commit>, and no revert: one that fails there can throw away the person's changes.",
  'Run git worktree remove --force <that folder>.',
  'Where the revert or the merge did not go through, change nothing in plan.json and tell the person that nothing was taken back.',
  'Never run git clean.',
  "In the work's plan.json take the field landed out of the item, where it holds that commit, and say that the item is open again.",
]
