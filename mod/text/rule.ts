// What the coordinator reads of a ruling, for its reply to the person.
import type { Ruling } from '../core/records.ts'
import { noteByHand } from './work.ts'
import { secretStrings } from './secrets.ts'

const heldFor: Readonly<Record<Ruling['reach'], string>> = {
  question: 'for this question alone',
  session: 'for this session',
  work: 'for this work',
}

export const ruleTexts = {
  // The fields
  words: 'What the person said, word for word.',
  reach:
    'What it holds for: what was asked alone, this session or this work. What they want from now on is no ruling: a ' +
    "setting goes to config, and anything else into Claude's memory or a CLAUDE.md.",
  number: 'A ruling that stands, by its number: with "reach" alone it gets that reach, and its words stay.',
  sets: 'The settings those words give a value for this session or this work, such as {"reviewFixRounds": 3}.',
  withdraw:
    'What those words take back: a ruling by its number, or the yes to a command by the command as it stands in the settings.',

  // What is wrong with them
  toRecord: '"words" and "reach" are given together, with "sets" where the words change a setting',
  toWiden: '"number" is given with "reach" and nothing else, since the words of that ruling stay',
  toWithdraw: '"withdraw" is given with "words" and nothing else',
  fromNowOn: (names: readonly string[]): string =>
    `"sets" gives a value for the reach session or work alone; from now on ${names.map((name) => `"${name}"`).join(', ')} ` +
    'is changed with "set" of config, and no ruling is recorded for it',

  // What it did
  taken: (number: number, reach: Ruling['reach']): string =>
    `Recorded as ruling ${String(number)}, and taken ${heldFor[reach]}.`,
  withdrawn: (number: number, earlier: number): string =>
    `Recorded as ruling ${String(number)}. Ruling ${String(earlier)} counts no more.`,
  yesWithdrawn: (number: number, command: string): string =>
    `Recorded as ruling ${String(number)}. The yes to this command is taken back, and orchestra shows it again before it runs: ${command}`,
  yesStands: (number: number, command: string): string =>
    `Recorded as ruling ${String(number)}, but the yes to this command still counts. Make the same call once more: ${command}`,
  /** The level of the open session stands in its record, which `plan` alone changes. */
  levelToo: (level: string): string =>
    `Now call plan with "way" at "${level}" and the reason in "wayReason": only that changes the level of this session.`,

  // Why it did nothing
  notStanding: (number: number): string => `No ruling that still counts has the number ${String(number)}.`,
  noYes: (command: string): string =>
    `No yes to this command is stored for this folder; /orchestra:status names each one that is: ${command}`,
}

/** The names of the steps, as the answer gives them where one breaks. */
export const ruleSteps = {
  record: 'record what the person said',
  askCredits: 'ask about paid usage, once what the person said was recorded',
}

export const ruleByHand: readonly string[] = [
  `Write no key, password or other secret into byhand.md, and put "${secretStrings.removed}" in its place.`,
  "Quote the person's words in one line of byhand.md, and say there whether they hold for this question, this session or this work.",
  'To take back the yes to a command, delete the file in policies/ whose "question" is that command.',
  noteByHand,
]
