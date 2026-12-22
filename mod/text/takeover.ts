// What a conversation says once another one has taken its folder.
import { inConversation } from './holder.ts'

/** `A`, `A and B`, `A, B and C`. */
const listed = (names: readonly string[]): string =>
  names.length < 2 ? names.join('') : `${names.slice(0, -1).join(', ')} and ${names.at(-1) ?? ''}`

export const takeoverStrings = {
  /** True whichever work the other conversation took the folder with. */
  goesOn: (title: string | null): string =>
    `Orchestra works in ${inConversation(title)} now, so it writes nothing from here any more. Type /orchestra:start to go on here.`,
  /** The agents of the work this conversation held that the step back stopped. */
  stopped: (work: string, names: readonly string[]): string =>
    names.length === 1
      ? `Orchestra stopped the agent of '${work}' that was at work from here: ${listed(names)}. Nothing it wrote is deleted.`
      : `Orchestra stopped the agents of '${work}' that were at work from here: ${listed(names)}. Nothing they wrote is deleted.`,

  /** The refusal of an agent's start, by a call or by a message, in a conversation that lost the folder. */
  noAgent:
    'Another conversation has taken this folder, so orchestra starts no agent of its own here until the person types ' +
    '/orchestra:start here.',

  /** The refusal of an agent's change of a file there. The agent reads it, unless it is stopped first. */
  noEdit:
    'Another conversation has taken this folder and goes on with the work, so this file was not changed. Change nothing ' +
    'more and end your turn: what you have written so far stays in your copy of the project.',

  /** The step that sets the records of agents that died with an earlier process to `stopped`. */
  markGone: 'mark as stopped the agents that no longer run',

  /** For the model alone, which sees nothing of what the person is shown. */
  forModel: (sentence: string): string =>
    `The person was just shown this: "${sentence}" ` +
    'Until the person types /orchestra:start here, do not go on with that work: change no file for it and start no ' +
    'agent. If the person asks for it, tell them the same. Answer everything else as in any other chat.',
}
