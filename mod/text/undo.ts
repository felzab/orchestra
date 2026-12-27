/** What `undo` asks and answers. Each text that ends a call says how things were left and what to do. */
import { listedCommits } from './land-direct.ts'
import { mostNamed } from './land-steps.ts'
import { listed as inARow } from './stop.ts'

const listed = (lines: readonly string[]): string => lines.map((line) => `- ${line}`).join('\n')

/** The call that takes this commit back. */
const undoCall = (commit: string): string => `/orchestra:do undo landing=${commit}`

/** A landing, or an undo of one, by its commits, the newest first: a change that Claude made itself can have several. */
export interface Named {
  /** The agent's name, or `null` for a change that Claude made itself. */
  readonly agent: string | null
  readonly commits: readonly string[]
}

const workOf = ({ agent }: Pick<Named, 'agent'>): string =>
  agent === null ? 'the change Claude made itself' : `the work of ${agent}`
/** The same where a sentence begins. */
const theWorkOf = (named: Pick<Named, 'agent'>): string => `T${workOf(named).slice(1)}`
const gitCommits = (commits: readonly string[]): string =>
  `the Git commit${commits.length > 1 ? 's' : ''} ${inARow(commits)}`

/** What the dialog names. `title` is of the plan's item, `null` where the landing has none. */
interface Asked extends Named {
  readonly title: string | null
  readonly work: string
  readonly branch: string
  /** Whether another landing of the item stays. */
  readonly hasRest: boolean
  /** Whether more than one commit that brought work in goes with it. */
  readonly isSeveral: boolean
  readonly unrecorded: Parameters<typeof listedCommits>[0]
}

export const undoTexts = {
  /** Where the log lost the line that names it. */
  someAgent: 'an agent',
  landing:
    "The landing to take back, by its commit or its agent's name, or the commit of an undo, which gives the work " +
    'back. Without it, the last landing. An agent\'s landing goes by itself. Of a change you made yourself every commit ' +
    'recorded for its item in that session goes, whichever of them is named. Where only one of those commits is to go, ' +
    "take it back yourself: in the session's folder run `git worktree add --detach <a new folder outside the project>`, " +
    "in that new one `git revert --no-edit <commit>`, and then in the session's folder `git merge --ff-only " +
    '--no-overwrite-ignore <the commit that made>`. Then call this with the commit you took back, which writes it down ' +
    'and takes nothing else back. Remove the new folder with `git worktree remove --force` in any case. Where Git ' +
    'stopped, make no such call: at a conflict ask the person which change to keep, and else tell them what Git said.',

  // Why nothing is taken back
  noWork: 'Orchestra has not finished any work in this folder yet, so there is nothing to take back.',
  /** `told` is the sentence on a file that could not be read. */
  unread: (told: string): string => `${told} Nothing was taken back.`,
  noBranch:
    'Git has no branch checked out in this folder, as in the middle of a rebase, so nothing was taken back. Finish or ' +
    'end what is open there and check a branch out. Then make the same call again.',
  nothingLanded: (work: string): string =>
    `Nothing has landed in the work "${work}", so there is nothing to take back.`,
  /** Nothing lands there, since one conversation builds it, so the log knows none of its commits. */
  noPlan: (work: string): string =>
    `Only work that went by a plan can be taken back this way, and "${work}" has none. Claude can take its commits back with Git: say which.`,
  unknown: (work: string): string =>
    `No landing in the work "${work}" fits what you gave: neither an agent's name nor the beginning of one single Git ` +
    'commit. Nothing was taken back. Without "landing" the last one is taken back.',
  unfinished: ({ agent, commit }: { readonly agent: string; readonly commit: string }): string =>
    `The work of ${agent} was merged as ${commit}, but its landing was cut off before it was written down, so nothing ` +
    `was taken back. /orchestra:do land agent=${agent} finishes it; then make the same call again. If that landing ` +
    `cannot be finished, tell Claude to take back the Git commit ${commit} by hand.`,
  already: (named: Named, undo: string, isLast: boolean): string =>
    `${isLast ? 'The last landing' : 'This one'}, ${inARow(named.commits)}, with ${workOf(named)}, is taken back already, by the ` +
    `Git commit ${undo}. Nothing was taken back now. To turn that undo round, type ${undoCall(undo)}.`,
  /** The same for the commit of an undo. */
  backAlready: (named: Named, undo: string): string =>
    `${theWorkOf(named)} was brought back already, by the Git commit ${undo}, which took its undo back. Nothing was ` +
    `changed now. To take the work back again, type ${undoCall(undo)}.`,
  notTakenBack: (named: Named): string =>
    `${theWorkOf(named)}, landed as ${inARow(named.commits)}, was not taken back.`,
  notBroughtBack: (named: Named): string =>
    `${theWorkOf(named)} was not brought back. Its undo, ${gitCommits(named.commits)}, still stands.`,
  conflict: (paths: readonly string[]): string =>
    `A later change stands on the same or on neighbouring lines in these files:\n${listed(paths)}\n` +
    'Every file is as it was before.',
  later: (landings: readonly Named[]): string =>
    'Later landings changed these files too, and can be taken back first, the newest first:\n' +
    listed(landings.map((named) => `${workOf(named)}, by ${undoCall(named.commits[0] ?? '')}`)),
  /** For the person who typed the command. */
  tellClaude: 'You can tell Claude which of the changes to keep.',
  /** Before Git's words, for the person who typed the command: those speak to Claude about "the person". */
  ownChange: (paths: readonly string[]): string =>
    `Your own change in ${paths.join(', ')} is in no Git commit yet. Commit it, or ask Claude to, and type the same command again.`,
  /** The same behind every other reason, whose text tells Claude what to do. */
  claudeCan: (isBack: boolean): string =>
    `You can tell Claude to put this right and then to ${isBack ? 'bring the work back' : 'take the work back'}.`,
  /** For Claude, who made the call. */
  askPerson: 'Ask the person which of the changes to keep, and make that change by hand.',

  // The dialog, where no session is open
  question: ({ title, work, branch, hasRest, isSeveral, unrecorded, ...named }: Asked, isBack: boolean): string => {
    const makes = `This makes a new Git commit on the Git branch "${branch}". Your other files stay as they are.`
    // Claude Code shows no question of more than 2,000 characters.
    const left =
      unrecorded.length === 0
        ? ''
        : `\n\nThese Git commits stand on the branch too and stay, since orchestra has no note of them:\n${listedCommits(unrecorded, 5)}`
    const takesAll = !isBack && isSeveral
    const one = `For one change alone, choose "${undoTexts.no}" and tell Claude which one.`
    if (title !== null && hasRest && takesAll) {
      return (
        `Take the changes Claude made itself to "${title}" out of your project? All of these changes go, and not only the ` +
        `last one. ${one} Everything else built for "${title}" stays. The changes that go were landed as ` +
        `${gitCommits(named.commits)} in "${work}". ${makes}${left}`
      )
    }
    if (title !== null && hasRest) {
      const part = `${workOf(named)} ${named.agent === null ? 'to' : 'on'} "${title}"`
      return (
        `${isBack ? `Bring ${part} back into your project?` : `Take ${part} out of your project?`} The rest of ` +
        `"${title}" stays. ${isBack ? 'What comes back was taken back by' : 'What goes was landed as'} ` +
        `${gitCommits(named.commits)} in "${work}". ${makes}${left}`
      )
    }
    const what = title === null ? `${workOf(named)} in "${work}"` : `"${title}"`
    const its = title === null ? 'It was' : `It is ${workOf(named)} in "${work}",`
    const whole = takesAll ? `This takes out all of it, and not only the last change. ${one} ` : ''
    const how = `${isBack ? 'taken back by' : 'landed as'} ${gitCommits(named.commits)}`
    return (
      `${isBack ? `Bring ${what} back into your project?` : `Take ${what} out of your project again?`} ${whole}${its} ${how}. ` +
      `${makes}${left}`
    )
  },
  yes: (isBack: boolean, isSeveral: boolean): string =>
    isBack ? 'Bring it back' : isSeveral ? 'Take all of it out' : 'Take it back',
  no: 'Change nothing',
  saidNo: 'Nothing was changed.',
  unanswered: (question: string): string =>
    `This question got no answer, so nothing was changed: ${question} If you saw no question, Claude Code is in ` +
    "don't-ask mode or nobody can be asked here.",
  changedMeanwhile:
    'Something changed here while the question stood open: the last landing, the Git branch or the open session. ' +
    'Nothing was taken back. Make the same call again to be asked anew.',

  // What was done
  undone: (named: Named, revert: string): string =>
    `${theWorkOf(named)}, landed as ${inARow(named.commits)}, was taken back by the new Git commit ${revert}. To have it again, type ` +
    `${undoCall(revert)}.`,
  back: (named: Named, revert: string): string =>
    `${theWorkOf(named)}, landed as ${inARow(named.commits)}, is back, by the new Git commit ${revert}. To take it back again, type ` +
    `${undoCall(revert)}.`,
  caughtUp: (named: Named, revert: string, isBack: boolean): string =>
    isBack
      ? `The Git commit ${revert} had brought ${workOf(named)} back, and that was not written down.`
      : `The Git commit ${revert} had taken back ${inARow(named.commits)}, with ${workOf(named)}, and that was not written down.`,
  /** `isPerson` is whether the person typed the command, and `hasCheck` whether the project may have one of its own to run. */
  untried: ({ isBack, isPerson, hasCheck }: { readonly isBack: boolean; readonly isPerson: boolean; readonly hasCheck: boolean }): string => {
    const why = isBack ? 'other parts may not fit what is back' : 'other parts may use what is gone'
    const check = isPerson ? "tell Claude to run the project's check" : "run the project's check"
    return `Nobody has tried the project since, and ${why}: ${hasCheck ? check : 'try it out once'}.`
  },
  /** The commits that may be a part of the change and that nobody recorded, or `null` where there are none. */
  unrecorded: (commits: Asked['unrecorded']): string | null =>
    commits.length === 0
      ? null
      : `These Git commits stand on the branch too and were not taken back, since orchestra has no note of them:\n${listedCommits(commits, mostNamed)}`,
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
  "Find the landing: the last line of the kind landed in the work's folder log holds it as commit, with its agent and its item. A landing that byhand.md, or a line of that log of the kind note with by-hand, names later than that line is the last one. Where its agent is null, it is a change you made yourself, and each other line landed with that item and no agent belongs to it.",
  'Run git log and look for a later commit that says "This reverts commit" and that name: then it is taken back already.',
  'In the checkout of the session run git worktree add --detach <a new folder outside the project>, and in that folder git revert --no-edit -m 1 <the landing>, without -m 1 where the commit has one parent, as an undo has. For a change of your own in several commits run git revert --no-commit <each of them, the newest first> and then git commit --no-verify, whose message holds the line "This reverts commit <its whole name>." for each. At a conflict of one commit ask the person which change to keep, settle it there and run git -c core.editor=true revert --continue. At one of several commits take that folder away, as below, take nothing back and ask the person which change to keep: there git revert --continue would commit a part alone.',
  "Note the commit git rev-parse HEAD names in that folder. In the session's checkout run git merge --ff-only --no-overwrite-ignore <that commit>, and no revert: one that fails there can throw away the person's changes.",
  'Run git worktree remove --force <that folder>.',
  'Where the revert or the merge did not go through, change nothing in plan.json and tell the person that nothing was taken back.',
  'Never run git clean.',
  "In the work's plan.json give the item in its field landed the newest landing of its own that still stands, or take the field out where none does. Say that the item is open again then, and with it its requirements.",
  'Open each finding again, with settle, that was closed as fixed with one of these commits as its evidence, or with one that git rev-list <the landing>^1..<the landing> lists. An undo of an undo opens none.',
]
