// What the coordinator reads of a ruling, for its reply to the person.
import { asOneLine } from '../core/one-line.ts'
import type { LedgerEntry, Ruling } from '../core/records.ts'
import { noteByHand } from './work.ts'
import { secretStrings } from './secrets.ts'

const heldFor: Readonly<Record<Ruling['reach'], string>> = {
  question: 'for this question alone',
  session: 'for this session',
  work: 'for this work',
}

export const ruleTexts = {
  // The fields
  words:
    'What the person said, word for word. While a start is under way, call this only after open: before it, the words ' +
    'would go to the work this conversation held until then.',
  question: 'The question those words answer, as it was put, where they do not say by themselves what was decided.',
  reach:
    'What it holds for: what was asked alone, this session or this work. What they want from now on is no ruling: a ' +
    "setting goes to config, and anything else into Claude's memory or a CLAUDE.md.",
  page:
    'The id of the page those words answer, such as 428d, where the person answered it in the chat and left no question of it ' +
    'open. It then waits for them no more.',
  number:
    'A ruling that stands, by its number: with "reach" it gets that reach, with "page" it answers that page, and its words stay.',
  sets:
    'The settings those words give a value for this session or this work, by the names and values of "set" in config, such ' +
    'as {"thoroughness": "simple"}.',
  withdraw:
    'What those words take back: a ruling by its number, or the yes to a command by the command as it stands in the settings.',

  // What is wrong with them
  toRecord: '"words" and "reach" are given together, with "question" where the words answer one and "sets" where they change a setting',
  toWiden: '"number" is given with "reach", with "page" or with both, and with nothing else, since the words of that ruling stay',
  toWithdraw: '"withdraw" is given with "words" and nothing else',
  fromNowOn: (names: readonly string[]): string =>
    `"sets" gives a value for the reach session or work alone; from now on ${names.map((name) => `"${name}"`).join(', ')} ` +
    'is changed with "set" of config, and no ruling is recorded for it',

  // What it did
  taken: (number: number, reach: Ruling['reach']): string =>
    `Recorded as ruling ${String(number)}, and taken ${heldFor[reach]}.`,
  /** A question left open in a dialog, or kept while the person was away, has an entry Claude may not know of. */
  stillOpen: (number: number, entries: readonly Pick<LedgerEntry, 'id' | 'text'>[]): string =>
    `Still open for the person: ${entries.map(({ id, text }) => `${id} ${JSON.stringify(asOneLine(text))}`).join(', ')}. ` +
    `Close with settle, as "ruled" by ruling ${String(number)}, each that these words answer, and leave the others open.`,
  /** A page some of whose questions stand in no entry, so that nothing else would say that they were answered. */
  stillOnPage: (number: number, page: string, count: number): string =>
    `The page ${page} still counts as waiting for the person, with ${count === 1 ? '1 question' : `${String(count)} questions`}. Where these words leave ` +
    `none of it open, call this again with "number" as ${String(number)} and "page" as "${page}" and nothing else: until then the ` +
    'person is told that it waits.',
  pageAnswered: (page: string): string => `The page ${page} counts as answered.`,
  pageWaits: (number: number, page: string): string =>
    `The page ${page} still counts as waiting. Call this again with "number" as ${String(number)} and "page" as "${page}" and nothing else.`,
  withdrawn: (number: number, earlier: number): string =>
    `Recorded as ruling ${String(number)}. Ruling ${String(earlier)} counts no more.`,
  closedBy: (entries: readonly Pick<LedgerEntry, 'id' | 'text'>[]): string =>
    `That answer had closed ${entries.map(({ id, text }) => `${id} ${JSON.stringify(asOneLine(text))}`).join(', ')}. Open each again with settle, unless these words settle it.`,
  yesWithdrawn: (number: number, command: string): string =>
    `Recorded as ruling ${String(number)}. The yes to this command is taken back, and orchestra shows it again before it runs: ${command}`,
  yesStands: (number: number, command: string): string =>
    `Recorded as ruling ${String(number)}, but the yes to this command still counts. Make the same call once more: ${command}`,
  /** Where a value for the work is given while one for the session stands, which comes before it. */
  outranked: (name: string): string =>
    `An answer for this session alone comes first for "${name}", so this one counts from the next session on. To have ` +
    'it count now, take that one back by its number.',
  /** The level of the open session stands in its record, which `open` alone changes. */
  levelToo: (level: string): string =>
    `Now call open with this work's name, their words in "request" and "way" at "${level}": only that changes the level of this session. ` +
    'Where this lowers the level and a mistake would do harm, the reply that ends the turn says once what harm.',
  levelToChoose:
    'Now choose the level yourself and call open with this work\'s name, their words in "request" and "way": only that changes the level of this session.',

  // What the person is shown of a value the coordinator gave or took back. The line on it stands behind.
  noted: (reach: Ruling['reach'], line: string): string =>
    `Claude noted a setting ${heldFor[reach]} alone, and your stored settings stay as they are. ${line}`,
  takenBack: (line: string): string =>
    `Claude took back a setting that was noted for a session or a work alone, and your stored settings stay as they are. ${line}`,

  // Why it did nothing
  notOpen: 'No work is open here yet, so this was not recorded. Make the same call again right after open.',
  noSession: 'No session of this work is open yet. Make the same call again once open has begun it.',
  noPage: (page: string): string =>
    `No page ${page} of this work waits for the person, so nothing was recorded. To record their words, make the call without "page".`,
  notStanding: (number: number): string => `No ruling that still counts has the number ${String(number)}.`,
  noYes: (command: string): string =>
    `No yes to this command is stored for this folder; /orchestra:status full names each one that is: ${command}`,
}

/** The names of the steps, as the answer gives them where one breaks. */
export const ruleSteps = {
  record: 'record what the person said',
  askCredits: 'ask about paid usage, once what the person said was recorded',
  readQuestions: 'look for the questions that are open for the person',
  endPage: 'note that the page was answered, once what the person said was recorded',
}

export const ruleByHand: readonly string[] = [
  `Write no key, password or other secret into byhand.md, and put "${secretStrings.removed}" in its place.`,
  "Quote the person's words in one line of byhand.md, and say there whether they hold for this question, this session or this work.",
  'Where the words answer all of a page, set the state of its round that waits to "answered" in asked/<page>.json.',
  'To take back the yes to a command, delete the file in policies/ whose "question" is that command.',
  noteByHand,
]
