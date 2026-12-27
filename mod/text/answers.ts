// What is said of the answers a person gave on a page. Claude reads it, and the person sees it in place of their message.
import { inConversation } from './holder.ts'
import { secretStrings } from './secrets.ts'
import { noteByHand, statePage } from './work.ts'

/** A text of the person's or of the page's on one line, with its line breaks and quotation marks told apart. */
const quoted = (text: string): string => JSON.stringify(text)

const sentence = (text: string): string => (text === '' ? '' : ` ${text}`)

interface Waiting {
  readonly page: string
  readonly round: number
  readonly count: number
  readonly link: string | null
  readonly path: string
}

export const answersTexts = {
  block:
    'The whole message with the answers from a page, as the person sent it: the lines from "orchestra answers <page> ' +
    'round <round>" on, or the message of the page\'s button with all that Claude Code put around it.',
  noBlock: '"block" holds no answers from a page: their first line reads "orchestra answers <page> round <round>"',

  // One line for each item, in the page's order. `said` is one of the clauses below.
  // The ruling's number stands before the clause: behind one that ends with an earlier answer it would seem to be of that.
  item: (
    { number, question, ruling }: { readonly number: number; readonly question: string; readonly ruling: number | null },
    said: string,
    note: string | null,
    isMasked: boolean,
  ): string =>
    `${String(number)}. ${quoted(question)}${ruling === null ? '' : ` (ruling ${String(ruling)})`}: ${said}.` +
    sentence(note === null ? '' : `Note: ${quoted(note)}.`) +
    sentence(isMasked ? 'Part of this looked like a secret and was not kept.' : ''),
  /** The question of an item that shares its words with another one of the page, as it stands in the list of what is open. */
  ofItem: (
    { page, round, number, short }: { readonly page: string; readonly round: number; readonly number: number; readonly short: string | null },
    question: string,
  ): string => `Page ${page}, round ${String(round)}, item ${String(number)}${short === null ? '' : ` (${short})`}: ${question}`,
  answered: (answer: string, isMarked: boolean): string => `${quoted(answer)}, ${isMarked ? 'marked' : 'as recommended'}`,
  stands: (answer: string, isMarked: boolean): string =>
    `${quoted(answer)} stands, ${isMarked ? 'marked' : 'left as recommended'} in answers that came before`,
  settled: 'not recorded, since this question was settled before these answers came, and what was said then stands',
  settledBy: (answer: string): string =>
    `not recorded, since this question was settled before these answers came, and what the person said then stands: ${quoted(answer)}`,
  /** The person answered the page in the chat, in words that name no item or several. */
  unclear: (ruling: number, words: string): string =>
    'not recorded, since the person answered this page in the chat, and nothing tells whether they meant this question: ' +
    `ruling ${String(ruling)} says ${quoted(words)}. Where it leaves this open, ask them`,
  /** The same mark as the person sent before, once they have answered the question in other words since. */
  outdated: (answer: string, since: string): string =>
    `${quoted(answer)} was sent before and was not recorded again, since the person's later answer stands: ${quoted(since)}`,
  open: 'not decided, so the question stays open',
  /** The page as the person sent it before, or a recommendation that they left as it was. */
  takenBack: 'not recorded, since the person took their answer to this back and marked no new one, so the question is open',
  missing: 'these answers leave it out, so the question stays open',
  /** `answer` is what the person marked there, or `null`. */
  anew: (round: number, later: number, answer: string | null): string =>
    `${answer === null ? 'left out' : `${quoted(answer)} was not recorded`}, since this answers round ${String(round)} and ` +
    `round ${String(later)} asks it anew`,
  /** Behind a new answer that takes the place of an earlier one. */
  builtAfter: (later: number): string =>
    `; round ${String(later)} was built after that page, so look whether something there rests on the earlier answer`,

  /** Behind the items, where one has a ruling and the work goes on. */
  reach:
    "Each holds for its question alone. Where one holds for longer, call rule with its ruling's number and the reach.",

  /**
   * Of a page that was given out and is not answered yet, for a conversation that may not know of it. `count` is of its
   * questions that are still open, and `path` is the file that holds what it asked.
   */
  waits: ({ page, round, count, link, path }: Waiting): string =>
    `Page ${page}, round ${String(round)}, with ${String(count)} question${count === 1 ? '' : 's'} still open, waits for ` +
    `the person's answers${link === null ? '' : `: ${link}`}. ` +
    (link === null
      ? "Its file was named in the reply that built it. Where they cannot find it, call show again with a title, the page's " +
        `language and the same items, which stand in ${path}, without their "number" and "sha256". `
      : '') +
    'Ask none of its questions in a dialog and build no further page until it is answered, unless they ask for one. ' +
    'Where rulings.jsonl holds their answer to it in their own words, it waits no more: go on from those.',

  // Why nothing was recorded
  noPage: (page: string): string =>
    `Nothing was recorded: the work in this folder asked nothing on a page "${page}".`,
  noRound: (page: string, round: number): string =>
    `Nothing was recorded: the page "${page}" had no round ${String(round)}.`,
  faulty: (faults: readonly string[]): string =>
    'Nothing was recorded, since these answers do not fit what the page asked. The person can send them again from the page.\n' +
    faults.map((fault) => `- ${fault}`).join('\n'),
  /** `why` is one of the four on a file below. */
  tryAgain: (why: string): string =>
    `Nothing was recorded. ${why} Tell the person so, and once that is put right, call the operation "answers" with these same answers.`,
  /** Something nobody foresaw, which can have come before the answers were written or behind it. */
  broke:
    'Something in orchestra broke while it recorded these answers, so some of them may not be recorded. Tell the person ' +
    'so, and call the operation "answers" with these same answers, which records what is missing and nothing twice.',
  /** The rulings stand, and a write behind them did not go through. */
  unfinished: (why: string): string =>
    `The answers are recorded, but the questions they answer may still stand open. ${why} Once that is put right, ` +
    'call the operation "answers" with these same answers, which closes them.',

  // What kept a file from being read or written
  held: (path: string): string =>
    `Orchestra could not change ${path}: another program holds it, or this account may not change it.`,
  unopened: (path: string, reason: string): string => `Orchestra could not read ${path}: ${reason}.`,
  damaged: (path: string, reason: string): string =>
    `Orchestra could not read ${path}: ${reason}. ${statePage}#mending-a-file says how a damaged file is repaired.`,
  stopped: 'Another conversation took this folder, or Claude Code ended this too early.',

  // What the program puts in the place of the message
  opening: (page: string, round: number): string => `Answers to page ${page}, round ${String(round)}.`,
  ending: 'Reply here from this, and go on with the work. Do not change the page and do not write in its thread.',
  /** The same once the work has ended. */
  endingOver:
    'Reply here from this. The work has ended, and a new one does not see these answers. So say what they change, and ' +
    'that the person types /orchestra:start in this conversation for the work on it, or says these answers again in ' +
    'another one. Do not change the page and do not write in its thread.',
  noWork:
    'Nothing was recorded, since this conversation holds no work of orchestra. The answers belong to the work in the ' +
    'folder the page was made in. Tell the person to type /orchestra:start here, and then to send the same answers once ' +
    'more, from the page or by pasting them. They are recorded then, if that work waits in this folder. Do nothing else ' +
    'about these answers, do not change the page and do not write in its thread.',
  takenOver: (title: string | null): string =>
    `Nothing was recorded, since orchestra works in ${inConversation(title)} now. Tell the person to paste the same ` +
    'answers there, or to type /orchestra:start here and then to send them once more. Do nothing else about these ' +
    'answers, do not go on with the work here, do not change the page and do not write in its thread.',
  /** Behind a text that says that something was not recorded, so that nothing the person wrote is lost. */
  asSent: (block: string): string => `These are the answers as they came:\n\n${block}`,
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
