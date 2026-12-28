// What `config` answers where it saves the project's commands the person has said yes to.
import { asOneLine } from '../core/one-line.ts'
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
    "The person has not said yes yet to these commands in this project's file, so none of them runs in this folder: " +
    `${named(commands)}. Where they named one themselves in the request and said yes to it, or once they say yes to a reply ` +
    'that names each, give it in "project" with their yes in "words". Otherwise orchestra shows them in a question before ' +
    'the first one runs.',
  noWords: (commands: readonly string[]): string =>
    `The person has not said yes to this yet: ${named(commands)}. Nothing was saved. Where they named it themselves ` +
    'in their request and said yes to it, make the same call with those words in the field "words". Otherwise name each command to them as ' +
    'it stands, and once they agree make it with their yes there.',
  notByScript:
    'A script may not say yes to a command for the person, since Claude can start one. Nothing was saved. Orchestra asks ' +
    'them itself before the command first runs.',
  holdsKey:
    'This command holds what looks like a key or a password, and saving it would put it into a Git commit, so nothing was ' +
    'saved. Put the value into an environment variable, name that in the command, and make the same call again.',
  /** What the person is shown of each yes, since the coordinator alone reads the answer. */
  noted: (command: string): string =>
    `Claude noted your yes to this command, which orchestra now runs in this folder when the work needs it: ` +
    `${named([command])}. If you did not say yes to it, tell Claude to take it back.`,
  kept: (commands: readonly string[]): string =>
    `The person's yes is kept for this folder and for each command as it stands: ${named(commands)}.`,
  keptHere: (commands: readonly string[]): string =>
    `The person's yes could not be stored, so it counts in this conversation alone: ${named(commands)}. The next ` +
    'conversation asks again.',
  noBranch:
    'This session has no Git branch, so nothing was written in the project. Write the value of "project" from this call, ' +
    'word for word, into the specification of the first session that builds, with the order to make this call there ' +
    'without "words": the commands are then written and committed, and nobody is asked.',

  committed: (branch: string): string => `A Git commit on \`${branch}\` holds ${file}, and no other file.`,
  /** Behind it, where the file was changed before the call. */
  alsoHeld:
    'It holds that file as it stood on the disk, with what had been changed there before and was in no Git commit yet.',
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
