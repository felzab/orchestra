// What a person reads of `remove`: the question with its list, and what became of it.
import type { Unreadable } from '../core/types.ts'
import { outsideTexts } from './remove-outside.ts'
import { listed } from './stop.ts'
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
  /** Whether that sentence names something to do before the yes. */
  readonly isUrgent?: boolean
}

/** An agent by its name and that of its work. */
export interface Agent {
  readonly name: string
  readonly work: string
}

function sizeOf(bytes: number): string {
  if (bytes < 1000) return `${String(bytes)} B`
  const units = ['KB', 'MB', 'GB']
  const step = Math.min(Math.floor(Math.log10(bytes) / 3), units.length)
  return `${(bytes / 1000 ** step).toFixed(1)} ${units[step - 1] ?? ''}`
}

/** The name of a thing beneath the folder of orchestra's that holds it, or `null` where none does. */
const nameIn = (roots: readonly string[], path: string): string | null => {
  const root = roots.find((one) => path.startsWith(`${one}/`))
  return root === undefined ? null : path.slice(root.length + 1)
}

const sum = (things: readonly Going[]): number => things.reduce((all, { size }) => all + (size ?? 0), 0)

/** What goes, a line for each work and one for the notes beside them, whose names say little to anybody, and where it lies. */
function going({ works, goes, roots }: Listed): string | null {
  if (goes.length === 0) return null
  const named = goes.map((one) => ({ ...one, name: nameIn(roots, one.path) }))
  const ofWork = (work: string): readonly Going[] => named.filter(({ name }) => name === work)
  const notes = named.filter(({ name }) => name !== null && !works.includes(name))
  const places = roots.filter((root) => goes.some(({ path }) => nameIn([root], path) !== null))
  return [
    '**This would be deleted**\n',
    ...works.map((work) => `- the work **${work}** (${sizeOf(sum(ofWork(work)))})`),
    ...(notes.length === 0 ? [] : [`- orchestra's own notes (${sizeOf(sum(notes))}): ${[...new Set(notes.map(({ name }) => name))].join(', ')}`]),
    ...named.filter(({ name }) => name === null).map(({ path }) => `- ${path}`),
    ...(works.length === 0 ? [] : ['\nA work goes with its request, your answers and its reports.']),
    ...(places.length === 0 ? [] : [`\nThe files lie in ${listed(places.map((one) => `\`${one}\``))}.`]),
  ].join('\n')
}

/** What the person set, which one of the answers keeps. */
const settingsOf = ({ own, roots }: Listed): string | null =>
  own === null || own.length === 0
    ? null
    : [
        `**Your settings**, deleted only by "${answers.everything}"\n`,
        ...own.map(({ path, size }) => `- ${nameIn(roots, path) ?? path} (${sizeOf(size ?? 0)})`),
      ].join('\n')

/** Commands behind a colon, each marked, as a sentence ends with them. */
const commands = /: (`git [^`]+`(?: and then `git [^`]+`)*)\.\s*/g

/** One thing that stays, with each command on a line of its own that can be copied whole. */
function stayingRow({ thing, stays }: Staying): string {
  const isPath = /^(?:[A-Za-z]:)?\//.test(thing)
  const why = stays.replace(commands, (_, marked: string) => `:\n\n\`\`\`\n${marked.split(' and then ').map((one) => one.slice(1, -1)).join('\n')}\n\`\`\`\n\n`)
  const row = `- ${isPath ? `\`${thing}\`` : `**${thing.charAt(0).toUpperCase()}${thing.slice(1)}**`}: ${why.trimEnd()}`
  return row.replaceAll(/\n(?=.)/g, '\n  ')
}

const entries = (files: readonly Unreadable[]): readonly string[] =>
  files.map(({ path, line, reason }) => workTexts.unreadableEntry(path, line, reason))

const paragraphs = (parts: readonly (string | null)[]): string => parts.filter((part) => part !== null).join('\n\n')

const answers = {
  everything: 'Delete everything',
  /** Offered only where there are both. */
  works: 'Delete the works, keep my settings',
  /** Where the question is about one. */
  work: 'Delete this work',
  list: 'Show me the whole list first',
  nothing: 'Delete nothing',
}

/** What the question is about. */
export interface Listed {
  /** The names of the works that go. */
  readonly works: readonly string[]
  readonly goes: readonly Going[]
  /** What the person set, or `null` where the question is about one work. */
  readonly own: readonly Going[] | null
  readonly stays: readonly Staying[]
  /** The agents of the works that go which may still be at work. */
  readonly unsure: readonly Agent[]
  /** The folders orchestra keeps its files in. */
  readonly roots: readonly string[]
}

const rowOf = ({ name, work }: Agent): string => `- ${name}, of the work "${work}"`

const mayWork = (agents: readonly Agent[], shown = agents.length): string | null =>
  agents.length === 0
    ? null
    : [
        'Orchestra did not see these agents end, so they may still be at work:',
        ...agents.slice(0, shown).map(rowOf),
        ...(agents.length > shown ? [`- and ${String(agents.length - shown)} more`] : []),
        `If the conversation that one of them works for is still open, type /orchestra:stop in that conversation first. If none is open any more, you need not wait for them.`,
      ].join('\n')

/** So many works stand in the question by their names, and of more the first ones and the number of the rest. */
const worksNamed = 5

/** So many things that stay are named in the question, a branch or a folder each. */
const othersNamed = 3

/** The works by name, with what a person made in them, which goes too. */
const ofWorks = (works: readonly string[]): string => {
  const names = works.length > worksNamed ? [...works.slice(0, worksNamed), `${String(works.length - worksNamed)} more`] : works
  return works.length === 1
    ? `- the work ${listed(names)}, with its request, your answers and its reports`
    : `- ${String(works.length)} works, ${listed(names)}, with their requests, your answers and their reports`
}

export const removeTexts = {
  answers,

  // The question
  /** The whole list, which the person gets as the answer where they ask for it. */
  list: (all: Listed): string =>
    paragraphs([
      going(all),
      settingsOf(all),
      removeTexts.staying(all.stays),
      mayWork(all.unsure),
      all.own !== null && all.works.length > 1 ? `To delete one work alone, type \`/orchestra:remove work=${all.works[0] ?? ''}\`, with its name.` : null,
    ]),
  /**
   * The question: what goes, what stays, and what the person has to know or do before a yes, of which `shown` agents and
   * `shown` things to do first stand in it one by one.
   */
  question: ({ works, goes, own, stays, unsure }: Listed, shown: number): string => {
    const isAll = own !== null
    const size = sum([...goes, ...(own ?? [])])
    const urgent = stays.filter(({ isUrgent }) => isUrgent)
    const others = stays.filter((one) => one.isUrgent !== true && one.thing !== outsideTexts.online).map(({ thing }) => `- ${thing}`)
    return paragraphs([
      `Delete what orchestra has saved ${isAll ? 'on this computer' : `about the work "${works.join('')}"`}? Nothing brings it back.`,
      [
        'This goes:',
        ...(works.length > 0 ? [ofWorks(works)] : goes.length > 0 ? ["- orchestra's own notes"] : []),
        ...(own === null || own.length === 0 ? [] : ['- your settings for orchestra, with your yeses to project commands']),
        `Together ${sizeOf(size)}${isAll ? ', from all your projects' : ''}.`,
        ...(works.length === 0 ? [] : ['Your answers and the reports lie nowhere else, so first copy what you want to keep.']),
      ].join('\n'),
      [
        'This stays:',
        '- your own files and Git commits',
        '- pages you have published, and what is on GitHub',
        ...(isAll ? [] : ['- your other works, and your settings for orchestra']),
        ...others.slice(0, othersNamed),
        ...(others.length > othersNamed ? [`- ${String(others.length - othersNamed)} more, which the list names`] : []),
      ].join('\n'),
      urgent.length === 0
        ? null
        : [
            "A project's folder is no longer where it was, so do this before you delete anything:",
            ...urgent.slice(0, shown).map(({ thing, stays: why }) => `- ${thing}: ${why}`),
            ...(urgent.length > shown ? [`- and ${String(urgent.length - shown)} more, which the list names`] : []),
          ].join('\n'),
      mayWork(unsure, shown),
    ])
  },
  staying: (stays: readonly Staying[]): string | null =>
    stays.length === 0
      ? null
      : [
          '**This stays**',
          ...(stays.some((one) => one.stays.includes('`git ')) ? ['The commands are for a terminal, which the desktop app opens under "Terminal".'] : []),
          ...stays.map(stayingRow),
        ].join('\n\n'),
  notOurs:
    'It belongs to no work that this version of orchestra can read, so it is left. Delete it yourself if you no longer need it.',
  /** Of a work whose folder is a link within the data root. */
  linked:
    'This is a link, a shortcut to another folder, so nothing is deleted through it. To delete the work, put that folder in the place of the link and type the command again.',

  /** Of the note on a repository that orchestra set up, which stays with it. */
  setUpHere: (repository: string): string =>
    `Orchestra set up Git here, in ${repository}, which stays too. By this note it goes on there as before if you use it ` +
    'again. Delete the note yourself if you will not.',

  /** Behind the shared folders, where the record of a work cannot be read. */
  mayBeNeeded:
    'They stay, since a work that cannot be read may need them. Once it is repaired, type the command again.',

  // Where nothing is deleted
  nothing: 'Nothing was deleted.',
  /** In front of the list the person asked for. */
  listFirst: '**Nothing is deleted yet.** Once you have read this list, type the command again to decide.',
  noAnswer: 'Nothing was deleted, since none of the offered answers was given.',
  /** `reason` is Claude Code's own words. */
  notAsked: (reason: string): string =>
    `Nothing was deleted, since Claude Code did not open the question. It said: ${reason}\n\nThis is what the question was about:`,
  nothingKept: 'Orchestra keeps nothing on this computer that it could delete.',
  newWork:
    'Nothing was deleted, since a work that was not on the list is there now. Type the command again to see the new list.',
  /** In front of why a file in `held/` could not go. */
  noneYet: 'No work was deleted yet.',
  noWork: (work: string): string =>
    `Orchestra keeps no work named "${work}", so nothing was deleted. /orchestra:remove, typed alone, lists everything it keeps and asks first.`,
  notRead: (sentence: string): string => `Nothing was deleted. ${sentence}`,
  notListed: (files: readonly Unreadable[]): string =>
    ['Nothing was deleted, since these could not be looked into and the list would lack them:', ...entries(files)].join(
      '\n',
    ),
  /** The agents of the works that would go and still work, and the files that do not say whether one does. */
  atWork: (agents: readonly Agent[], files: readonly Unreadable[]): string =>
    paragraphs([
      removeTexts.nothing,
      agents.length === 0
        ? null
        : [
            'These agents are still at work:',
            ...agents.map(rowOf),
            'Type /orchestra:stop in the conversation each one works for, and then this command again. If that conversation is closed, type this command again once an hour has passed since anything happened there.',
          ].join('\n'),
      files.length === 0
        ? null
        : [
            'These files are damaged or cannot be opened, so orchestra cannot tell whether an agent is at work. Repair them first:',
            ...entries(files),
            `${howToMend}.`,
          ].join('\n'),
    ]),

  // Where something is
  deletedWork: (work: string): string => `What orchestra kept about the work "${work}" is deleted.`,
  /** `settings` is `null` where the person had set nothing. */
  deletedAll: (settings: 'deleted' | 'left' | null): string => {
    if (settings === null) return 'What orchestra kept on this computer is deleted.'
    return settings === 'deleted'
      ? 'What orchestra kept on this computer is deleted, and your settings and your yeses to project commands with it.'
      : 'What orchestra kept on this computer is deleted. Your settings and your yeses to project commands are still there.'
  },
  stuck: (files: readonly Unreadable[]): string =>
    [
      'Not everything could be deleted. These are still there:',
      ...entries(files),
      'Close what uses them, and type the same command again: it takes the rest.',
    ].join('\n'),
  /** Behind the path of a folder, as its reason. */
  notEmpty: 'it holds something that was not on the list',
}

/** The steps of `remove`, as a fault names the one that broke. */
export const removeSteps = {
  list: 'list what orchestra keeps on this computer',
  agents: 'look for agents that are at work',
  free: 'delete the file that names the conversation of the folder',
  outside: "take orchestra's line out of Git's exclude file",
  take: 'delete what was listed',
}
