// What a conversation says once another one has taken its folder.
import { inConversation } from './holder.ts'

export const takeoverStrings = {
  sameWork: (title: string | null): string =>
    `This work goes on in ${inConversation(title)}. I have changed nothing. Type /orchestra:start to go on here.`,
  otherWork: (title: string | null): string =>
    `Another piece of work goes on in this folder now, in ${inConversation(title)}. This one stays as it is. ` +
    'Type /orchestra:start to go on here.',
  answerLost: 'Your answer was not recorded.',

  /** For the model alone, which sees nothing of what the person is shown. */
  forModel: (sentence: string, keepsTools: boolean): string =>
    `The person was just shown this: "${sentence}"` +
    (keepsTools ? '' : " Orchestra's tools are gone from this conversation.") +
    ' Until the person types /orchestra:start here, do not go on with that work: change no file for it and start no ' +
    'agent. If the person asks for it, tell them the same. Answer everything else as in any other chat.',
}
