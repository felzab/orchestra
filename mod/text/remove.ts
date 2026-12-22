// What a person reads of `remove`: the question with its list, and what became of it.
import type { Unreadable } from '../core/types.ts'
import { howToMend, workTexts } from './work.ts'

/** Something that goes, with its size in bytes, or `null` where it has none of its own, as a line in a file. */
interface Going {
  readonly path: string
  readonly size: number | null
}

/** Something that stays, with a sentence on why. */
interface Staying {
  readonly thing: string
  readonly stays: string
}

function sizeOf(bytes: number): string {
  if (bytes < 1000) return `${String(bytes)} B`
  const units = ['KB', 'MB', 'GB']
  const step = Math.min(Math.floor(Math.log10(bytes) / 3), units.length)
  return `${(bytes / 1000 ** step).toFixed(1)} ${units[step - 1] ?? ''}`
}

const going = (heading: string, things: readonly Going[]): string | null =>
  things.length === 0
    ? null
    : [heading, ...things.map(({ path, size }) => `- ${path}${size === null ? '' : ` (${sizeOf(size)})`}`)].join('\n')

const entries = (files: readonly Unreadable[]): readonly string[] =>
  files.map(({ path, line, reason }) => workTexts.unreadableEntry(path, line, reason))

const paragraphs = (parts: readonly (string | null)[]): string => parts.filter((part) => part !== null).join('\n\n')

const answers = {
  work: 'Delete this work',
  works: 'Delete the works',
  worksAndSettings: 'Delete the works and my settings',
  nothing: 'Delete nothing',
}

/** `own` is `null` where the question is about one work. */
const goesIf = (own: readonly Going[] | null): string =>
  own === null ? 'This is deleted if you say so:' : `This is deleted by each answer but "${answers.nothing}":`
const ownIf = `This is what you set. It is deleted only by "${answers.worksAndSettings}":`

export const removeTexts = {
  answers,

  // The question
  /** The whole list. `own` is what the person set, which is `null` where the question is about one work. */
  list: (goes: readonly Going[], own: readonly Going[] | null, stays: readonly Staying[]): string =>
    paragraphs([going(goesIf(own), goes), going(ownIf, own ?? []), removeTexts.staying(stays)]),
  /** What stands in the question where the whole list is too long for it: so many of what goes, and of what stays the number. */
  shortList: (goes: readonly Going[], shown: number, own: readonly Going[] | null, stays: number): string =>
    paragraphs([
      [
        going(goesIf(own), goes.slice(0, shown)) ?? goesIf(own),
        ...(shown === goes.length ? [] : [`- and ${String(goes.length - shown)} more, listed above`]),
        `Together: ${sizeOf(goes.reduce((sum, { size }) => sum + (size ?? 0), 0))}.`,
      ].join('\n'),
      going(ownIf, own ?? []),
      `What stays: ${String(stays)} in number. The whole list stands in the conversation above. What stays is named once more in the reply, with the command that deletes it where there is one.`,
    ]),
  staying: (stays: readonly Staying[]): string | null =>
    stays.length === 0
      ? null
      : ['This stays:', ...stays.map(({ thing, stays: why }) => `- ${thing}: ${why}`)].join('\n'),
  question: (list: string, work: string | null): string =>
    paragraphs([
      list,
      `Nothing brings back what is deleted. ${work === null ? 'Delete what orchestra keeps on this computer?' : `Delete the work "${work}"?`}`,
    ]),
  notOurs:
    'It belongs to no work that this version of orchestra can read, so it is left. Delete it yourself if you no longer need it.',

  // Where nothing is deleted
  nothing: 'Nothing was deleted.',
  noAnswer: 'Nothing was deleted, since none of the offered answers was given. This is what the question was about:',
  /** `reason` is Claude Code's own words. */
  notAsked: (reason: string): string =>
    `Nothing was deleted, since Claude Code did not open the question. It said: ${reason}\n\nThis is what the question was about:`,
  nothingKept: 'Orchestra keeps nothing on this computer that it could delete.',
  noWork: (work: string): string =>
    `Orchestra keeps no work named "${work}", so nothing was deleted. /orchestra:remove, typed alone, lists everything it keeps and asks first.`,
  notRead: (sentence: string): string => `Nothing was deleted. ${sentence}`,
  notListed: (files: readonly Unreadable[]): string =>
    ['Nothing was deleted, since these could not be looked into and the list would lack them:', ...entries(files)].join(
      '\n',
    ),
  /** The agents of the works that would go and still work, and the files that do not say whether one does. */
  atWork: (agents: readonly { readonly name: string; readonly work: string }[], files: readonly Unreadable[]): string =>
    paragraphs([
      removeTexts.nothing,
      agents.length === 0
        ? null
        : [
            'These agents are still at work:',
            ...agents.map(({ name, work }) => `- ${name}, of the work "${work}"`),
            'Type /orchestra:stop in the conversation each one works for, and then this command again. If that conversation is closed, this command goes through an hour after the last thing that happened there.',
          ].join('\n'),
      files.length === 0
        ? null
        : [
            'Whether an agent is at work cannot be told from these files, so they are repaired first:',
            ...entries(files),
            `${howToMend}.`,
          ].join('\n'),
    ]),

  // Where something is
  deletedWork: (work: string): string => `The work "${work}" is deleted.`,
  deletedAll: (isWithSettings: boolean): string =>
    isWithSettings
      ? 'What orchestra kept on this computer is deleted, and your settings and stored answers with it.'
      : 'What orchestra kept on this computer is deleted. Your settings and stored answers are still there.',
  stuck: (files: readonly Unreadable[]): string =>
    [
      'Not everything could be deleted. These are still there:',
      ...entries(files),
      'Close what uses them, and type the same command again: it takes the rest.',
    ].join('\n'),
  /** Behind the path of a folder, as its reason. */
  notEmpty: 'it holds something that was not on the list, or that belongs to a work that is still there',
}

/** The steps of `remove`, as a fault names the one that broke. */
export const removeSteps = {
  list: 'list what orchestra keeps on this computer',
  agents: 'look for agents that are at work',
  free: 'delete the file that names the conversation of the folder',
  outside: "take orchestra's line out of Git's exclude file",
  take: 'delete what was listed',
}
