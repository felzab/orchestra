/** What is said of files that changed while agents worked. It never says that one agent changed them. */
import { asOneLine } from '../core/one-line.ts'

/** How many paths the coordinator is told, whose conversation holds every one of them from then on. */
const mostTold = 20

const whileWorked = (agents: readonly string[]): string => `changed while ${agents.map(asOneLine).join(', ')} worked`
const listed = (paths: readonly string[]): string => paths.map((path) => `\`${asOneLine(path)}\``).join(', ')

export const outsideChangesTexts = {
  /** The line for the coordinator, after an agent's report. */
  told: (agents: readonly string[], paths: readonly string[]): string => {
    const left = paths.length - mostTold
    const more = left > 0 ? `, and ${String(left)} more, which \`status\` lists` : ''
    return (
      `These files ${whileWorked(agents)}, or are new or gone since then: ${listed(paths.slice(0, mostTold))}${more}. ` +
      'Orchestra did not do this itself and cannot tell who did. It can have been an agent, a command you ran ' +
      'yourself, another program or the person.'
    )
  },

  // In `status`
  heading:
    'Files that are changed, new or gone, and not by orchestra. It cannot tell who did it, and it may have been you:',
  line: (agents: readonly string[], paths: readonly string[]): string => `- ${whileWorked(agents)}: ${listed(paths)}`,
  /** For the person who typed the command: `agents` say what each does, and one of them can end with a comma. */
  plainLine: (agents: readonly string[], paths: readonly string[]): string =>
    `- changed while ${agents.map(asOneLine).join(' and ')} worked: ${listed(paths)}`,
}
