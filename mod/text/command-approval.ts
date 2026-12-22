// The dialog that shows the person the commands of the project's file before the first of them runs.

/**
 * A command as it stands, but for the signs a dialog may hide or obey, such as a terminal's code for hidden text or a mark
 * that turns the reading direction, each of which is shown as its escape: the file may be a stranger's.
 */
export const shownAs = (command: string): string =>
  command.replace(/[^\P{C}\n\t]/gu, (sign) => `\\u{${(sign.codePointAt(0) ?? 0).toString(16)}}`)

export const approvalTexts = {
  yes: (count: number): string => (count === 1 ? 'Run it' : 'Run them'),
  no: (count: number): string => (count === 1 ? 'Do not run it' : 'Do not run them'),
  /** Each command stands in it whole. */
  question: (commands: readonly string[]): string => {
    const isOne = commands.length === 1
    return [
      `Orchestra asks for your yes before it runs ${isOne ? 'a command' : `${String(commands.length)} commands`} on the computer where Claude Code works. ${isOne ? 'It stands' : 'They stand'} in this project's file .claude/orchestra/config.json, for example to set up an agent's copy of the project or to check the work:`,
      commands.map((command) => `- ${shownAs(command)}`).join('\n'),
      `If you say yes, orchestra runs ${isOne ? 'it' : 'each of them'} whenever the work in this folder needs it. It asks again only about a command whose text has changed. ${isOne ? 'Run it?' : 'Run them?'}`,
    ].join('\n\n')
  },
}
