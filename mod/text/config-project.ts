// What `config` answers where it saves the project's commands the person has said yes to.
import { asOneLine } from '../core/order.ts'
import { shownAs } from './command-approval.ts'
import { workTexts } from './work.ts'

const file = '.claude/orchestra/config.json'
const named = (commands: readonly string[]): string =>
  commands.map((command) => `\`${asOneLine(shownAs(command))}\``).join(', ')

export const configProjectTexts = {
  /** The message of the commit. */
  message: "chore: save the project's commands for orchestra",

  /** Behind the list of the settings. */
  withoutYes: (commands: readonly string[]): string =>
    `For this folder no yes is stored for these commands of the project's file: ${named(commands)}. Orchestra asks for it ` +
    'before the first of them runs.',
  noWords: (commands: readonly string[]): string =>
    `The person has not said yes to this yet: ${named(commands)}. Nothing was saved. Name each command to them as it ` +
    'stands, and once they agree make the same call with their yes in the field "words".',
  notByScript:
    'A script may not say yes to a command for the person, since Claude can start one. Nothing was saved. Orchestra asks ' +
    'them itself before the command first runs.',
  kept: (commands: readonly string[]): string =>
    `The person's yes is kept for this folder and for each command as it stands: ${named(commands)}.`,
  keptHere: (commands: readonly string[]): string =>
    `The person's yes could not be stored, so it counts in this conversation alone: ${named(commands)}. The next ` +
    'conversation asks again.',
  noBranch:
    'This session has no Git branch, so nothing was written in the project. The next session that has one makes the ' +
    'same call without "words": the commands are then written and committed, and nobody is asked.',

  committed: (branch: string): string => `A Git commit on \`${branch}\` holds ${file}, and no other file.`,
  already: `${file} holds all of it already and has no change that is not in a Git commit.`,
  ignored:
    `Git ignores ${file} in this project, so the file was written and not committed. Tell the person: the commands count ` +
    'on this computer alone.',
  /** `words` are Git's own, or those of the hook. */
  notCommitted: (words: string): string =>
    `${file} was written, but Git or a hook of the project's did not take the commit. The commands count all the same, and ` +
    'the work can go on. Tell the person, and once the reason is mended make the same call again. This was said:\n' +
    workTexts.quote(words),
}

/** The names of the steps, as the answer gives them where one breaks. */
export const configProjectSteps = {
  keepYes: "keep the person's yes to the project's commands",
  askBars: "compare the conversation and the branch with the session's",
  write: "write the project's settings",
  commit: "commit the project's settings",
}
