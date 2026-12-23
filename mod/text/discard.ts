// What `discard` answers, and `end` where it gives a runner's work up.
import { workTexts } from './work.ts'

const unchanged = 'Nothing was given up.'

export const discardTexts = {
  // What the fields are for
  keep: 'True where the person said to keep its tree: nothing is given up, and no start asks about that tree again.',
  work: 'The work the agent belongs to, where that one has ended.',
  reasonOrKeep: 'give either "reason", to give the work up, or "keep" as true, to leave its tree as it is, and not both',

  // Why nothing is given up
  noSession: `No session of a work is open in this conversation. ${unchanged} Call "begin": it goes on with a session that is open, or says how the operation "open" begins one.`,
  notEnded: (work: string): string =>
    `No work "${work}" of this folder has ended. ${unchanged} An agent of the work that goes on here is named without "work".`,
  noAgent: `No agent of this name has started in this work. ${unchanged} Give the name as the agent's order has it.`,
  /** `told` is the sentence on the file. */
  unread: (told: string): string => `${told} So the agent counts as running. ${unchanged}`,
  nothing: (name: string): string =>
    `No copy of the project and no Git branch is known for ${name}, or both are gone. ${unchanged}`,
  /** The same where the person says to keep it. */
  nothingKept: (name: string): string =>
    `Nothing is left of ${name} that could be kept: its copy of the project and its Git branch are gone, or it never had them.`,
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
  /** The days count from the end of the session, or from now where the agent's work has ended. */
  kept: (branches: readonly { readonly branch: string; readonly tip: string }[], isWorkOver: boolean): string =>
    `What it left is kept in Git and is deleted some days ${isWorkOver ? 'from now' : 'after this session has ended'}, seven unless the setting \`keepWorkingFilesDays\` says otherwise:\n` +
    branches.map(({ branch, tip }) => `- the branch "${branch}", which ends at the commit ${tip}`).join('\n'),
  /** In place of both, also behind a landing, whose work stays. */
  noneKept: (name: string): string =>
    `The copy of the project that ${name} worked in is removed. It held nothing that is not on the session's Git branch too.`,
  stays: (name: string): string =>
    `What ${name} left stays as it is, in its copy of the project or on its Git branch, and no start asks about it again.`,
  /** Behind it. `why` is what Git said, or a sentence of the program's own. */
  notLocked: (why: string): string =>
    'But that copy could not be locked in Git. Without the lock Claude Code may delete it by itself after some weeks, with ' +
    'the files in it that Git ignores. Tell Claude to keep it once more, or copy out what you need. This is why:\n' +
    workTexts.quote(why.trim()),
}

/** The names of the steps, as the answer gives them where one breaks. */
export const discardSteps = {
  readAgent: "read the agent's record",
  keep: 'keep in Git what the agent left',
  noteKept: "note that the agent's tree stays",
  record: "note that the agent's work is given up",
  remove: "remove the agent's tree, whose work is kept in Git",
}
