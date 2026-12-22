// What a conversation says once another one has taken its folder.
import { inConversation } from './holder.ts'

/** `A`, `A and B`, `A, B and C`. */
const listed = (names: readonly string[]): string =>
  names.length < 2 ? names.join('') : `${names.slice(0, -1).join(', ')} and ${names.at(-1) ?? ''}`

export const takeoverStrings = {
  sameWork: (title: string | null): string =>
    `This work goes on in ${inConversation(title)}, so orchestra writes nothing into it from here any more. Type /orchestra:start to go on here.`,
  otherWork: (title: string | null): string =>
    `Another piece of work goes on in this folder now, in ${inConversation(title)}. This one stays as it is. ` +
    'Type /orchestra:start to go on here.',
  answerLost: 'Your answer was not recorded.',
  /** Before what was done to the agents of a work that has ended, of which nothing else is said. */
  taken: 'Another conversation has taken this folder.',
  /** The agents of the work this conversation held that the step back stopped. */
  stopped: (work: string, names: readonly string[]): string =>
    names.length === 1
      ? `Orchestra stopped the agent of '${work}' that was at work from here: ${listed(names)}. Nothing it wrote is deleted.`
      : `Orchestra stopped the agents of '${work}' that were at work from here: ${listed(names)}. Nothing they wrote is deleted.`,
  /** Those `TaskStop` did not end. */
  unstopped: (work: string, names: readonly string[]): string =>
    `Orchestra could not stop ${names.length === 1 ? 'this agent' : 'these agents'} of '${work}', which may still ` +
    `be at work: ${listed(names)}. Stop ${names.length === 1 ? 'it' : 'them'} from Claude Code's list of background tasks.`,
  /** An index of `started/` or a record that could not be read, so that its agent was not stopped. */
  unread: (path: string): string =>
    `Orchestra could not read ${path}, so it did not stop the agent it names, which may still be at work: look for it in Claude Code's list of background tasks.`,

  /** The refusal of an agent's start, by a call or by a message, in a conversation that lost the folder. */
  noAgent:
    'Another conversation has taken this folder, so orchestra starts no agent of its own here until the person types ' +
    '/orchestra:start here.',

  /** The step that sets the records of agents that died with an earlier process to `stopped`. */
  markGone: 'mark as stopped the agents that no longer run',

  /** For the model alone, which sees nothing of what the person is shown. */
  forModel: (sentence: string): string =>
    `The person was just shown this: "${sentence}" Orchestra's tools are being taken out of this conversation. ` +
    'Until the person types /orchestra:start here, do not go on with that work: change no file for it and start no ' +
    'agent. If the person asks for it, tell them the same. Answer everything else as in any other chat.',
}
