// What `config` answers where Claude sets the project's commands.
import { named } from './command-approval.ts'
import { workTexts } from './work.ts'

const file = '.claude/orchestra/config.json'

export const configProjectTexts = {
  /** The message of the commit. */
  message: "chore: save the project's commands for orchestra",

  withoutYes: (commands: readonly string[]): string =>
    "The person has not said yes yet to these commands in this project's file, so none of them runs in this folder: " +
    `${named(commands)}. Orchestra shows them in a question before the first one runs.`,
  holdsKey:
    'This command holds what looks like a key or a password, and saving it would put it into a Git commit, so nothing was ' +
    'saved. Put the value into an environment variable, name that in the command, and make the same call again.',
  kept: (commands: readonly string[]): string =>
    `The person's yes is kept for this folder and for each command as it stands: ${named(commands)}.`,
  keptHere: (commands: readonly string[]): string =>
    `The person's yes could not be stored, so it counts in this conversation alone: ${named(commands)}. The next ` +
    'conversation asks again.',
  committed: (branch: string): string => `A Git commit on \`${branch}\` holds ${file}, and no other file.`,
  /** Behind it, where the file was changed before the call. */
  alsoHeld:
    'It holds that file as it stood on the disk, with what had been changed there before and was in no Git commit yet.',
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
  askBars: "compare the conversation and the branch with the session's",
  ask: "ask the person about the project's commands",
  commit: "commit the project's settings",
}
