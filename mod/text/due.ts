// The line the program submits at the end of a turn where something is due. The coordinator reads it as a prompt, and the
// person sees it in the conversation, so `opening` says first who wrote it.
/** What follows on the same line begins a sentence of its own. */
const closed = (text: string): string => (/[.!?]$/.test(text) ? text : `${text}.`)

/** In front of each prompt the program submits, once. */
export const opening = 'Orchestra wrote this for Claude, not the person, who need do nothing.'

export const dueTexts = {
  opening: 'Due now:',
  /** An entry of the ledger whose trigger has come. `why` is one of the five below, and `text` stands on one line. */
  entry: (id: string, why: string, text: string): string => `${id} waits no longer, since ${why}: ${closed(text)}`,
  reported: (name: string): string => `${name} has answered`,
  unreported: (name: string): string => `${name} has ended without an answer`,
  weekFree: "the week's usage lets new agents start again",
  wentOn: 'the person went on after their stop',
  slotFree: 'no agent runs and there is room for one',
  question: (id: string, name: string, hasEnded = false): string =>
    `Answer the question of ${name} (${id}) with a message${hasEnded ? ', which starts it again, or close it with settle where its answer has settled it. Where only the person can answer it, put it to them with the ask tool instead, and then close it as ruled with settle.' : ` to it. Any message to it closes the question, unless it says "${id} stays open".`}`,
  /** Every question that counts, those named before among them. */
  unasked: (count: number): string =>
    count === 1
      ? '1 question to the person is open and was not put to them yet.'
      : `${String(count)} questions to the person are open and were not put to them yet.`,
  /** Once the reply to the person who leaves has ended the turn, and nobody runs. */
  alone:
    'The person is away, and this work has not ended: go on with it now to its end, without a word of theirs. An agent that their ' +
    'stop ended goes out again under a new name. Run a command that takes minutes in the foreground, with a `timeout` of up to ' +
    '600000, since they are told that nothing runs once your turn ends. Where all that is left waits for them, end the turn.',
}
