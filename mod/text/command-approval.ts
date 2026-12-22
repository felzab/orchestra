// The dialog that shows the person the commands of the project's file before the first of them runs.

export const approvalTexts = {
  yes: (count: number): string => (count === 1 ? 'Run it' : 'Run them'),
  no: (count: number): string => (count === 1 ? 'Do not run it' : 'Do not run them'),
  /** Each command stands in it whole. */
  question: (commands: readonly string[]): string => {
    const [named, run] =
      commands.length === 1 ? ['a command', 'Run it?'] : [`${String(commands.length)} commands`, 'Run them?']
    return [
      `This project's file .claude/orchestra/config.json names ${named} for orchestra to run on this computer, such as to set up an agent's copy of the project or to check the work:`,
      commands.map((command) => `- ${command}`).join('\n'),
      `Your yes counts in this folder until a command changes. ${run}`,
    ].join('\n\n')
  },
}
