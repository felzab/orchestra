// What `begin` says of the work it goes on with, and of how it was started. The coordinator reads it.
import { onOneLine } from '../core/one-line.ts'
import type { Helper, LedgerEntry, PlannedItem } from '../core/records.ts'
import { moment } from './holder.ts'
import { listedCommits } from './land-direct.ts'

type Item = Pick<PlannedItem, 'id' | 'title'>

const named = ({ id, title }: Item): string => `${id} ${onOneLine(title)}`
const listed = (items: readonly Item[]): string => items.map(named).join(', ')
const byAgent = (agents: readonly Pick<Helper, 'name' | 'item'>[]): string =>
  agents.map(({ name, item }) => (typeof item === 'string' ? `${name} (${item})` : name)).join(', ')
const counted = (count: number, path: string): string => `${String(count)}, named in ${path}`

/** One mode is named, since it spares them the questions about edits and those about commands. */
const askedLess =
  'Say in one sentence of its own, behind the lines of "Shall I build this?" and in the same question, or as a ' +
  'line of the playback, and where nothing is asked, in one line before you build, that Claude Code will often ask for their permission while you work, and that it asks less once ' +
  'they choose "Auto" in the mode selector under the input box; in a terminal ' +
  'Shift+Tab switches it.'

export const startViewTexts = {
  // How it was started
  nobodyThere:
    'Nobody typed /orchestra:start here: a script did, so nobody can answer. Open no dialog, whatever else stands below, ' +
    'and name in the reply what you would have asked. Go on only where the words of the request themselves say yes beforehand, ' +
    'and then as `open` says. Otherwise open no session and send out no agent: say the whole playback in the reply, or what "Shall I ' +
    'build this?" would say, and, in that case alone, as its last line /orchestra:start and nothing else.',
  levelSet: (level: string): string => `The person set the level "${level}" for their works.`,
  defaultMode:
    'This conversation is in default mode, where Claude Code asks the person about each edit of an agent and each ' +
    `command they have not allowed. ${askedLess}`,
  acceptEditsMode:
    'This conversation is in accept-edits mode, where Claude Code asks the person about each command of an agent that ' +
    `they have not allowed. ${askedLess}`,

  // A work that waits and is not gone on with
  /** Without it Claude searches the whole data root for the plan of such a work. */
  filesOf: (work: string, folder: string): string =>
    `  The files of "${work}" stand in ${folder}, and reading them does not take the work over.`,

  // The session
  stopStands:
    'Nothing new starts until the person goes on, since their stop stands. They go on by typing /orchestra:start, or by ' +
    'telling you so: then call `stop` with `goOn`.',
  /** `builds` is the plan's sentence on it, which is said where no specification says more. */
  planned: (session: string, specification: string | null, builds: string | null = null): string => {
    if (specification !== null) return `Next session: "${session}", with its specification in ${onOneLine(specification)}.`
    return `Next session: "${session}"${builds === null ? '' : `. It builds, in the plan's words: ${onOneLine(builds)}`}.`
  },
  began: (start: string): string => `The session began ${moment(start)}.`,
  lastLine: (at: string): string => `The last line of the work's log was written ${moment(at)}.`,
  /** In the plan session of a work that still plans. `page` is the guide's, by its whole path. */
  plans: (page: string): string =>
    `This session plans: read ${page} and go on at its first step whose result does not stand yet.`,
  note: (path: string): string => `The last session left a note: ${path}`,

  // The plan of a session that stopped
  noItem: 'The plan holds no item yet.',
  landed: (items: readonly Item[]): string =>
    items.length === 0 ? 'Nothing has landed yet.' : `Landed: ${listed(items)}.`,
  landedCount: (count: number, path: string): string => `Landed: ${counted(count, path)}.`,
  left: (items: readonly Item[]): string => `Not landed: ${listed(items)}.`,
  leftCount: (count: number, path: string): string => `Not landed: ${counted(count, path)}.`,
  /** The parts of a review that no reader has reported on. */
  unread: (items: readonly Item[]): string => `No reader has reported on these parts of the review: ${listed(items)}.`,
  allLanded: 'Every item has landed or was given up, so none is ready to go out. Go on as ending.md says, and then call end, which names what is still to be read, mended or checked.',
  /** Commits on the session's branch that nobody has recorded, as where Claude made one and was cut off before `land`. */
  unrecorded: (commits: Parameters<typeof listedCommits>[0]): string =>
    `These commits came onto the branch since the session began, and the log holds none of them:\n${listedCommits(commits, 5)}\n` +
    'Record each that is your own change by `land`, with the item it is for, before anything goes out for that item. ' +
    "Record none that the person made, and none by which you stored a change of the person's.",
  /** Those that have not reported stand in a sentence of their own. */
  reported: (agents: readonly Pick<Helper, 'name' | 'item'>[]): string =>
    `These agents have reported, and their work has not landed: ${byAgent(agents)}.`,
  unjudged: (agents: readonly Pick<Helper, 'name' | 'item'>[]): string =>
    `These agents have reported, and nobody has judged their reports yet: ${byAgent(agents)}. Judge each before ` +
    'anything goes out for its item.',
  /** Those whose start waits for the week or for a free place, or since the person's stop, which may be lifted by now. */
  held: (agents: readonly Pick<Helper, 'name' | 'item'>[]): string =>
    `These agents wait to go out: ${byAgent(agents)}. Where this answer says to make one of these calls again, make it now. ` +
    'Otherwise orchestra names each once it may go out.',
  ready: (item: Item): string => `Next item that is ready: ${named(item)}.`,
  noneReady:
    'No item is ready: each that is left waits for another one or belongs to a later session, or an agent works on it or ' +
    'its paths, or nothing of it is left to send an agent out for.',
  nextUnknown:
    'Which item is ready is not known, since Git, or a file of the work, could not say what each agent left. Send out ' +
    'no agent for an item before that is known.',

  // The open entries
  persons: 'The person has these to do or to answer:',
  undecided: 'Other open questions, and findings nobody has decided on:',
  inherited: 'Left open by earlier sessions:',
  /** The person's stand under a heading that says so. */
  entry: ({ id, kind, text, holder, item }: LedgerEntry): string => {
    const has = holder === 'person' ? '' : holder === 'coordinator' ? ', Claude has it' : `, with: ${holder}`
    return `- ${id} (${kind}${has}${item === undefined ? '' : `, ${item} fixes it`}): ${onOneLine(text)}`
  },
  entryCount: (heading: string, count: number, folder: string): string => `${heading} ${counted(count, folder)}.`,
}
