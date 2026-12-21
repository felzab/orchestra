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
  /** The agents of the work this conversation held that the step back stopped. */
  stopped: (work: string, names: readonly string[]): string =>
    names.length === 1
      ? `Orchestra stopped the helper of '${work}' that was at work from here: ${listed(names)}. Its copy of the project stays as it is.`
      : `Orchestra stopped the helpers of '${work}' that were at work from here: ${listed(names)}. Their copies of the project stay as they are.`,
  /** Those `TaskStop` did not end. */
  unstopped: (work: string, names: readonly string[]): string =>
    `Orchestra could not stop ${names.length === 1 ? 'this helper' : 'these helpers'} of '${work}', which may still ` +
    `be at work: ${listed(names)}. Stop ${names.length === 1 ? 'it' : 'them'} with /tasks.`,
  /** An index of `started/` or a record that could not be read, so that whether its agent runs is not known. */
  unread: (path: string): string =>
    `Orchestra could not read ${path}, so it does not know whether the helper it names is still at work. /tasks lists every helper.`,

  /** The refusal of an agent's start, by a call or by a message, in a conversation that lost the folder. */
  noAgent:
    'Another conversation has taken this folder, so orchestra starts no agent of its own here. ' +
    'Type /orchestra:start to go on here.',

  /** The step that sets the records of agents that died with an earlier process to `stopped`. */
  markGone: 'mark as stopped the agents that no longer run',

  /** For the model alone, which sees nothing of what the person is shown. */
  forModel: (sentence: string): string =>
    `The person was just shown this: "${sentence}" Orchestra's tools are being taken out of this conversation. ` +
    'Until the person types /orchestra:start here, do not go on with that work: change no file for it and start no ' +
    'agent. If the person asks for it, tell them the same. Answer everything else as in any other chat.',
}
