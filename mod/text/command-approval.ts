// The dialog that shows the person the commands of the project's file before the first of them runs.
import { asOneLine } from '../core/one-line.ts'

/**
 * A command as it stands, but for the signs a dialog may hide or obey, such as a terminal's code for hidden text or a mark
 * that turns the reading direction, each of which is shown as its escape: the file may be a stranger's.
 */
export const shownAs = (command: string): string =>
  command.replace(/[^\P{C}\n\t]/gu, (sign) => `\\u{${(sign.codePointAt(0) ?? 0).toString(16)}}`)

/** The commands by their text, each on one line. */
export const named = (commands: readonly string[]): string =>
  commands.map((command) => `\`${asOneLine(shownAs(command))}\``).join(', ')

export const approvalTexts = {
  yes: (count: number): string => (count === 1 ? 'Run it' : 'Run them'),
  no: (count: number): string => (count === 1 ? 'Do not run it' : 'Do not run them'),
  /** The question, with each command whole among the entries between `above` and `below`. */
  question: (commands: readonly string[]) => {
    const count = commands.length
    const isOne = count === 1
    return {
      above: `Orchestra asks for your yes before it runs ${isOne ? 'a command' : `${String(count)} commands`} on the computer where Claude Code works. ${isOne ? 'It stands' : 'They stand'} in this project's file .claude/orchestra/config.json, for example to set up an agent's copy of the project or to check the work:\n\n`,
      entries: commands.map((command) => `- ${shownAs(command)}`),
      below: `\n\nIf you say yes, orchestra runs ${isOne ? 'it' : 'each of them'} whenever the work in this folder needs it. It asks again only about a command whose text has changed. ${isOne ? 'Run it?' : 'Run them?'}`,
    }
  },
  /** For Claude, where the person typed an answer of their own. */
  ownWords: (words: string): string =>
    `Asked whether the project's commands may run, the person answered in their own words, so none ran: ${JSON.stringify(words)}. Go by them before the question comes again.`,
  /** Behind a no to what Claude itself has just set, for Claude. */
  refused: (commands: readonly string[]): string =>
    `The person said no to this, so it does not run in this conversation, though it stands in the project's file: ` +
    `${named(commands)}. The next conversation asks again, and so does this one once the command is changed.`,
  barred: (commands: readonly string[]): string =>
    `A permission rule of the person's keeps Claude from running this, so orchestra does not run it either, though it stands in the project's file: ${named(commands)}.`,
  /** `reason` is Claude Code's own words. */
  notAsked: (count: number, reason: string): string => {
    const isOne = count === 1
    return `Orchestra needs your yes to ${isOne ? 'a command' : `${String(count)} commands`} in this project's file .claude/orchestra/config.json and could not ask you, so ${isOne ? 'it does' : 'they do'} not run. It asks again the next time the work needs ${isOne ? 'it' : 'one of them'}. Claude Code did not open the question and said: ${reason.replace(/\s+/g, ' ')}`
  },
}
