// What an agent, the coordinator and a person read of the command that sets up an agent's tree.
import type { Approval } from '../core/types.ts'

/** How the command ended: with its exit code, by its time (`null`), or not run at all, for want of the person's yes. */
export type Ending = number | null | Exclude<Approval, 'allowed'>

function wordEnding(ending: Ending): string {
  if (ending === null) return 'it was stopped after ten minutes, before it was done'
  if (ending === 'unasked') return 'it did not run, since the person has not said yes to it'
  if (ending === 'refused') {
    return 'it did not run, since the person said no to it; the next conversation, or a changed command, asks again'
  }
  return `it ended with exit code ${String(ending)}`
}

export const treeSetupTexts = {
  /** The whole of `set-up.txt`. `printed` holds the last lines the command printed, and may be empty. */
  file: (command: string, ending: Ending, printed: string): string =>
    `The command that sets up this copy of the project: ${command}\nWhat became of it: ${wordEnding(ending)}.\n` +
    (printed === '' ? '' : `\nIts last lines:\n${printed}\n`),
  /**
   * For the reply to the dispatch. `agent` is its name, `null` for one that is not orchestra's. The command stands quoted,
   * so that a line break in it words no line of orchestra's.
   */
  note: (agent: string | null, command: string, ending: Ending, path: string): string =>
    `The agent${agent === null ? '' : ` ${agent}`}'s copy of the project was not set up as it should be by the command ${JSON.stringify(command)}: ` +
    `${wordEnding(ending)}. The agent has started all the same, and ${path} holds what is known of it.`,
  gitMissing: 'Git could not be started',
  noCheckout: (path: string): string => `${path} is no longer a copy of the project that Git knows. If it was an agent's copy, delete it by hand once nobody needs what is in it`,
  cutOff: 'Git names more changed files there than orchestra can read',
  /** The step, as a fault names it. */
  keep: "keep what the set-up of an agent's tree printed and left",
}
