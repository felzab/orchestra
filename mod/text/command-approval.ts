// The dialog that shows the person the commands of the project's file before the first of them runs.

/**
 * A command as it stands, but for the signs a dialog may hide or obey, such as a terminal's code for hidden text or a mark
 * that turns the reading direction, each of which is shown as its escape: the file may be a stranger's.
 */
export const shownAs = (command: string): string =>
  command.replace(/[^\P{C}\n\t]/gu, (sign) => `\\u{${(sign.codePointAt(0) ?? 0).toString(16)}}`)

const listOf = (commands: readonly string[]): string => commands.map((command) => `- ${shownAs(command)}`).join('\n')

/** The beginning of a command's first line, with a sign where the command goes on. */
function startOf(command: string): string {
  const shown = shownAs(command)
  const start = /^.{0,100}/u.exec(shown)?.[0] ?? ''
  return start === shown ? shown : `${start} [...]`
}

/** The question about so many commands. `where` ends the sentence that says where they stand. */
function questionWith(count: number, where: string, list: string): string {
  const isOne = count === 1
  return [
    `Orchestra asks for your yes before it runs ${isOne ? 'a command' : `${String(count)} commands`} on the computer where Claude Code works. ${isOne ? 'It stands' : 'They stand'} in this project's file .claude/orchestra/config.json, for example to set up an agent's copy of the project or to check the work${where}:`,
    list,
    `If you say yes, orchestra runs ${isOne ? 'it' : 'each of them'} whenever the work in this folder needs it. It asks again only about a command whose text has changed. ${isOne ? 'Run it?' : 'Run them?'}`,
  ].join('\n\n')
}

export const approvalTexts = {
  yes: (count: number): string => (count === 1 ? 'Run it' : 'Run them'),
  no: (count: number): string => (count === 1 ? 'Do not run it' : 'Do not run them'),
  /** Each command whole. */
  list: listOf,
  /** Each command stands in it whole. */
  question: (commands: readonly string[]): string => questionWith(commands.length, '', listOf(commands)),
  /** What is asked where the whole list stands in the conversation above: how each of the first `shown` commands begins. */
  shortQuestion: (commands: readonly string[], shown: number): string => {
    const [stands, isCut] = commands.length === 1 ? ['It stands', 'it'] : ['Each stands', 'one']
    return questionWith(
      commands.length,
      `. ${stands} whole in the conversation above. Here "[...]" marks where ${isCut} is cut`,
      [
        ...commands.slice(0, shown).map((command) => `- ${startOf(command)}`),
        ...(shown === commands.length ? [] : [`- and ${String(commands.length - shown)} more, listed above`]),
      ].join('\n'),
    )
  },
  /** `reason` is Claude Code's own words. */
  notAsked: (count: number, reason: string): string => {
    const isOne = count === 1
    return `Orchestra needs your yes to ${isOne ? 'a command' : `${String(count)} commands`} in this project's file .claude/orchestra/config.json and could not ask you, so ${isOne ? 'it does' : 'they do'} not run. It asks again the next time the work needs ${isOne ? 'it' : 'one of them'}. Claude Code did not open the question and said: ${reason}`
  },
}
