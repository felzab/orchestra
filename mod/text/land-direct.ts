/** What `land` answers where the coordinator records a change it made and committed itself. */
import { mostNamed } from './land-steps.ts'

const nothing = 'Nothing was recorded.'

/** How many changed lines a change of the coordinator's holds at most before it asks itself whether one conversation can still hold it. */
export const mostLines = 7000

interface ShownCommit {
  readonly id: string
  readonly subject: string
}

/** Commits, each in a line with its subject, and how many more than `most` there are. */
export const listedCommits = (commits: readonly ShownCommit[], most: number): string =>
  [
    ...commits.slice(0, most).map(({ id, subject }) => `- ${id} ${subject.slice(0, 80)}`),
    ...(commits.length > most ? [`- and ${String(commits.length - most)} more`] : []),
  ].join('\n')

/** The recipe of `land` for a change of the coordinator's own, before the line every recipe ends with. */
export const landDirectByHand =
  'For a change you made and committed yourself none of the steps above is needed. Of land.steps in ' +
  ".claude/orchestra/config.json run each command one of whose patterns matches a path of the change in the session's " +
  "checkout, with the person's yes as above, and commit what it changed there by its path. Write the newest commit of the " +
  'change into landed of its item in plan.json, and name each of its commits in the line below. For either kind of landing ' +
  'close, with settle, each finding of the item that it repaired.'

export const landDirectTexts = {
  item: 'For a change you made and committed yourself, in place of "agent": the id of the plan\'s item it is for.',
  commit: "Beside item: the commit that holds the change, by the beginning of its name. It lies on the session's branch.",
  oneForm: 'needs either `agent` alone, or `item` and `commit` together',

  // Why nothing is recorded
  noItem: (item: string): string =>
    `The plan of this work has no item "${item}". ${nothing} The operation "plan" adds one, and ` +
    '/orchestra:do plan-show shows those there are, each with its id.',
  noCommit: (word: string): string => `Git knows no single commit whose name begins with ${word}. ${nothing}`,
  notOnBranch: (commit: string, branch: string): string =>
    `The commit ${commit} is not on the Git branch "${branch}" of this session. ${nothing}`,
  isBefore: (commit: string): string =>
    `The commit ${commit} was there before this session began, so it is no change of this session. ${nothing}`,
  isMerge: (commit: string): string =>
    `The commit ${commit} is a merge, and only a commit you made of your own change is recorded. ${nothing}`,
  cameByMerge: (commit: string): string =>
    `The commit ${commit} came onto the branch with a merge, so it is no change you made here. ${nothing}`,
  isLanding: (commit: string, agent: string): string =>
    `The commit ${commit} is the landing of ${agent}, which the log holds already. ${nothing}`,
  isUndo: (commit: string): string =>
    `The commit ${commit} takes back an earlier one, so it is an undo and no change of its own. ${nothing} To turn it ` +
    'round, call "undo" with it.',
  ofItem: (commit: string, item: string | null): string =>
    `The commit ${commit} is recorded for ${item ?? 'no item'} already. ${nothing}`,
  isUndone: (commit: string): string =>
    `The commit ${commit} was recorded and taken back again since. ${nothing} To have it again, call "undo" with the ` +
    'commit that took it back.',

  // What was recorded
  recorded: (commit: string, item: string, branch: string): string =>
    `The commit ${commit} on the Git branch "${branch}" is recorded as your own change for ${item}.`,
  /** Of requirements that were shown to hold before this landing. For an agent's work too. */
  proveAgain: (ids: readonly string[], item: string): string =>
    `A proof counts for the landing it was made on alone. Once nothing more of ${item} is to be mended, prove ${ids.length === 1 ? 'this' : 'these'} again with \`prove\`, before you call \`end\`: ${ids.join(', ')}.`,
  callAgain: 'So this is not recorded in full, and no step of the project was run. Make the same call again.',
  hasGrown: (lines: number): string =>
    `Your change holds ${String(lines)} changed lines by now, more than ${String(mostLines)}. Ask yourself, before you ` +
    'change anything else, whether this conversation can still hold it with all that is left to build. Where it cannot, writers build the rest.',
  unrecorded: (commits: readonly ShownCommit[], item: string): string =>
    [
      'These commits came onto the branch since the session began, and the log holds none of them:',
      listedCommits(commits, mostNamed),
      `Record each that belongs to this change, by the same call with item="${item}" and that commit. Record none that the ` +
        "person made, and none by which you stored a change of the person's.",
    ].join('\n'),
}

/** The names of the steps, as the answer gives them where one breaks. */
export const landDirectSteps = {
  look: 'look at the commit and what the log holds of it',
  count: 'count the lines of the change',
  runSteps: "run the project's steps in the session's folder",
}
