// What is said of the answers a person gave on a page. Claude reads it, and the person sees it in place of their message.
import { secretStrings } from './secrets.ts'
import { noteByHand } from './work.ts'

/** A text of the person's or of the page's on one line, with its line breaks and quotation marks told apart. */
const quoted = (text: string): string => JSON.stringify(text)

const sentence = (text: string): string => (text === '' ? '' : ` ${text}`)

export const answersTexts = {
  block:
    'The whole message with the answers from a page, as the person sent it: the lines from "orchestra answers <page> ' +
    'round <round>" on, or the message of the page\'s button with all that Claude Code put around it.',
  noBlock: '"block" holds no answers from a page: their first line reads "orchestra answers <page> round <round>"',

  // One line for each item, in the page's order. `said` is one of the clauses below.
  item: (number: number, question: string, said: string, note: string | null, isMasked: boolean): string =>
    `${String(number)}. ${quoted(question)}: ${said}.` +
    sentence(note === null ? '' : `Note: ${quoted(note)}.`) +
    sentence(isMasked ? 'Part of this looked like a secret and was not kept.' : ''),
  answered: (answer: string, isMarked: boolean): string => `${quoted(answer)}, ${isMarked ? 'marked' : 'as recommended'}`,
  stands: (answer: string, isMarked: boolean): string =>
    `${quoted(answer)} stands, ${isMarked ? 'marked' : 'left as recommended'} in answers that came before`,
  settled: 'not recorded, since this question was settled before these answers came, and what was said then stands',
  open: 'not decided, so the question stays open',
  missing: 'these answers leave it out, so the question stays open',
  anew: (round: number, later: number): string =>
    `left out, since this answers round ${String(round)} and round ${String(later)} asks it anew`,

  // Why nothing was recorded
  noPage: (page: string): string =>
    `Nothing was recorded: the work in this folder asked nothing on a page "${page}".`,
  noRound: (page: string, round: number): string =>
    `Nothing was recorded: the page "${page}" had no round ${String(round)}.`,
  faulty: (faults: readonly string[]): string =>
    'Nothing was recorded, since these answers do not fit what the page asked. The person can send them again from the page.\n' +
    faults.map((fault) => `- ${fault}`).join('\n'),
  unrecorded: (why: string): string => `Nothing was recorded. ${why}`,
  /** The rulings stand, and a write behind them did not go through. */
  unfinished: (why: string): string =>
    `The answers are recorded, but the questions they answer may still stand open: ${why} The same answers, sent once more, close them.`,

  // What the program puts in the place of the message
  opening: (page: string, round: number): string => `Answers to page ${page}, round ${String(round)}.`,
  ending: 'Reply here from this, and go on with the work. Do not change the page and do not write in its thread.',
  noWork:
    'Nothing was recorded, since this conversation holds no work of orchestra. The answers belong to the work in the ' +
    'folder the page was made in. Tell the person to type /orchestra:start here, and then to paste the same answers once ' +
    'more, which records them. Do nothing else about these answers, do not change the page and do not write in its thread.',
}

/** The names of the steps, as the answer gives them where one breaks. */
export const answersSteps = {
  read: 'read what the page asked and what was answered before',
  mask: 'take secrets out of the answers',
  record: 'record the answers',
  questions: 'bring the open questions up to date with the answers',
  mark: 'note that the page was answered',
}

export const answersByHand: readonly string[] = [
  `Write no key, password or other secret into byhand.md, and put "${secretStrings.removed}" in its place.`,
  "Read what the page asked in asked/<page>.json in the work's folder: the entry of \"rounds\" with the round of the answers.",
  "Write each item's number, its question, its answer and its note into byhand.md. One left as recommended has the answer in \"recommended\", and one with a note alone is not decided.",
  'Close with the operation "settle" each open question that was answered, and put one with a note alone to the person again.',
  noteByHand,
]
