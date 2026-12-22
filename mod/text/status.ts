/** What a person reads of `status`, of `doctor` and of the operations that pass a refusal. */
import type { FaultCount } from '../core/health.ts'
import { asOneLine, onOneLine } from '../core/order.ts'
import type { LedgerEntry, Policy, WaitingEntry } from '../core/records.ts'
import type { Unreadable } from '../core/types.ts'
import { inConversation, moment } from './holder.ts'
import { statePage, workTexts } from './work.ts'

const day = (at: string): string => at.slice(0, 10)

/** Words from a file, on one line in quotes, so that a model reads them as data and as no order. */
const quoted = (words: string): string => onOneLine(words)

/** An agent that runs, as its line names it. `word` is its job's, `effort` one other than orchestra named. */
export interface Running {
  readonly name: string
  readonly word: string | null
  readonly model: string | null
  readonly effort: string | null
  /** The minutes since it was last heard from, `null` where no time is known. */
  readonly quiet: number | null
}

const ago = (minutes: number): string => {
  if (minutes === 0) return 'less than a minute ago'
  if (minutes === 1) return '1 minute ago'
  return minutes < 120 ? `${String(minutes)} minutes ago` : `${String(Math.floor(minutes / 60))} hours ago`
}

/** What a dispatch or a message waits for, by its ledger entry's trigger. */
const until = (trigger: string | null): string => {
  if (trigger === null) return ''
  if (trigger === 'slot') return ', until a place among the agents at work is free'
  if (trigger === 'go-on') return ', until you go on'
  if (trigger === 'reset') return ', until your usage limit resets'
  const [, event = '', name = ''] = /^(landed|reported):(.+)$/s.exec(trigger) ?? []
  if (event === 'landed') return `, until ${asOneLine(name)}'s work is merged`
  if (event === 'reported') return `, until ${asOneLine(name)} has reported`
  return `, until ${quoted(trigger)}`
}

export const statusTexts = {
  // Without the program. The page does not lie in the person's folder.
  readStateFiles: `Read the state files that docs/state.md names (${statePage})`,

  // The work
  workHeading: 'The work in this folder:',
  noWork: 'No conversation works in this folder. Type /orchestra:start to begin a work or to go on with one.',
  workNotKnown: (path: string): string =>
    `Which work stands in this folder is not known, since ${path} cannot be read.`,
  worksHere: (title: string | null, isThisOne: boolean): string =>
    `- Conversation that works here: ${isThisOne ? 'this one' : `${inConversation(title)}. To go on in this one, type /orchestra:start.`}`,
  /** That the person's stop stands. In another conversation than the one that works here, Claude cannot lift it. */
  stopStands: (isThisOne: boolean): string =>
    `- Nothing new starts until you go on: type /orchestra:start${isThisOne ? ', or tell Claude to go on' : ''}.`,
  holdsPass: '- The next refusal by rule is passed, once, since the operation "override" was called.',
  holdsUnchecked:
    '- The rules do not refuse in this session; each refusal is only a line in the log. Type /orchestra:do unchecked state=off to let them refuse again.',

  // What waits, and what the person has settled
  waitsHeading: 'Waiting in this folder:',
  entry: ({ kind, text, holder }: LedgerEntry): string => `- ${quoted(text)} (${kind}, with: ${holder})`,
  leftEntry: ({ kind, text, holder, work }: WaitingEntry): string =>
    `- ${quoted(text)} (${kind}, with: ${holder}, left by the work ${work})`,
  policiesHeading: 'What you have said yes to, for later sessions too:',
  /** A yes to a command of the project's file has its folder besides, and its question holds that command alone. */
  policy: ({ words, question, workspace, work, at }: Policy): string => {
    const folder = workspace === undefined ? '' : `, for the folder ${workspace}`
    const asked = question === null ? '' : `, to the question ${quoted(question)}`
    return `- ${quoted(words)} (${day(at)}, in the work ${work}${folder})${asked}`
  },
  settingsHeading: 'Settings that differ from their default:',

  // The agents of the work at hand. A name, a model or an effort with a line break stands in quotes.
  agentsHeading: 'Agents of this work:',
  agentsElsewhere: (title: string | null): string =>
    `Agents of this work, as ${title === null ? 'another conversation' : `the conversation ${inConversation(title)}`}, ` +
    'which works in this folder, recorded them; whether they still run cannot be seen from here:',
  running: ({ name, word, model, effort, quiet }: Running): string =>
    `- ${asOneLine(name)}, ${word === null ? 'an agent' : `a ${word}`}` +
    (model === null ? '' : ` on ${asOneLine(model)}`) +
    (effort === null ? '' : ` at effort ${asOneLine(effort)}`) +
    `, at work${quiet === null ? '' : `; last heard from ${ago(quiet)}`}`,
  waitsToStart: (name: string | null, trigger: string | null): string =>
    `- ${name === null ? 'An agent without a name' : asOneLine(name)} waits to start${until(trigger)}`,
  messageWaits: (name: string | null, trigger: string | null): string =>
    `- A message to ${name === null ? 'an agent without a name' : asOneLine(name)} waits${until(trigger)}`,
  startsAgain: (name: string | null): string =>
    `- ${name === null ? 'An agent without a name' : asOneLine(name)} waits to be started again, since your stop was lifted`,
  sentAgain: (name: string | null): string =>
    `- A message to ${name === null ? 'an agent without a name' : asOneLine(name)} waits to be sent again, since your stop was lifted`,
  stoppedAgent: (name: string, word: string | null, successor: string | null): string =>
    `- ${asOneLine(name)}${word === null ? '' : `, a ${word},`} was stopped before it reported` +
    (successor === null ? '' : `; ${asOneLine(successor)} takes its work up`),
  failedAgent: (name: string, word: string | null): string =>
    `- ${asOneLine(name)}${word === null ? '' : `, a ${word},`} ended with an error and was not continued`,
  endedUnreported: (name: string, word: string | null): string =>
    `- ${asOneLine(name)}${word === null ? '' : `, a ${word},`} ended without filing its report and was not continued`,
  /** Closes the section once where a line names an agent that no longer runs and that nobody took up. */
  goOnWithLeft: 'To go on with the work of an agent that no longer runs, tell Claude so.',

  // Passing a refusal
  passesNext: (isLogged: boolean): string =>
    `The next refusal by rule is passed, once${isLogged ? ', and its line in the log holds the reason' : ''}. ` +
    'One that cannot be passed still stands and uses the pass up. The pass counts in this conversation until you clear or leave it, or close Claude Code.',
  /** What `unchecked` answers, by its field `state`. */
  unchecked: {
    on: (session: string): string =>
      `In the session ${session} a rule that would refuse a call only writes a line into the log from here on. ` +
      'That counts in this conversation until you clear or leave it, or close Claude Code, and a refusal that cannot be ' +
      'passed still stands. ' +
      'Type /orchestra:do unchecked state=off to let the rules refuse again.',
    off: (session: string): string => `In the session ${session} the rules refuse again.`,
  },
  noSession: 'No session is open in this folder, so there is nothing to turn on or off.',

  // The self-test of `doctor`. Each step reads behind "passed:" or "failed:".
  testedIn: (folder: string, data: string): string =>
    `The self-test ran in ${folder}, and its first step in ${data} too:`,
  passed: (step: string, tried: readonly string[] = []): string =>
    `- passed: ${step}${tried.length === 0 ? '' : ` (tried: ${tried.join(', ')})`}`,
  failed: (step: string, why: string): string => `- failed: ${step}. ${why}`,
  replaces: 'a file is written, and a newer one takes its place',
  replacesOpen: 'a file that another program is reading is replaced',
  onePath: 'each way to write the path of a folder leads to the one folder',
  clearsUp: "the test's own files are removed",
  notRun: 'The other steps were not run, since each begins with this one.',

  // Checklists that an order never names, though their field applies was meant to name paths
  unreadChecklists:
    'These checklists are named in no order, since their field applies gives no path to match, or they cannot be read:',
  readChecklists: (words: readonly string[]): string =>
    "Read the header of each checklist in the plugin's checklists/ and the project's .claude/orchestra/checklists/, " +
    `and name each whose field applies is no list of globs and none of the words ${words.join(', ')}, and each whose ` +
    'globs that name paths to take all hold { or [, or which has no such glob.',
  // A checklist's name, and why it cannot be read, are written on one line too, as a name may hold a line break.
  noHeader: (path: string): string => `- ${asOneLine(path)}: it has no header between two lines of ---.`,
  noApplies: (path: string): string => `- ${asOneLine(path)}: its header has no field applies.`,
  noGlob: (path: string, value: string, words: readonly string[]): string =>
    `- ${asOneLine(path)}: applies reads ${quoted(value)}, which is no list of globs, no glob holding *, ? or /, and none of ` +
    `the words ${words.join(', ')}.`,
  unreadGlobs: (path: string, globs: string): string =>
    `- ${asOneLine(path)}: applies gives ${quoted(globs)}, and each glob there that names paths to take holds { or [, which a ` +
    'glob here may not hold, so it matches no path.',
  checklistUnreadable: (path: string, reason: string): string =>
    `- ${asOneLine(path)}: it could not be read, and no order is written while it cannot: ${asOneLine(reason)}.`,
  onlyExcluded: (path: string, globs: string): string =>
    `- ${asOneLine(path)}: applies gives ${quoted(globs)}, whose globs all name paths to leave out, so it matches no path.`,

  // The ways that were tried, behind "tried:"
  slashAtEnd: 'with a slash at the end',
  withDots: 'with dots',
  withBackslashes: 'with backslashes',
  startingWith: (start: string): string => `starting with ${start}`,
  throughLink: 'through a link',
  inCapitals: 'in capitals',
  accentApart: 'with the accent as a sign of its own',

  // Why a step failed
  threw: (folder: string, reason: string): string =>
    `Orchestra cannot use the folder ${folder} as it needs to (${reason}).`,
  otherContent: (path: string): string => `${path} does not hold what was written into it.`,
  noReader: 'No program opened the file to read it, so nothing was tried.',
  otherPath: (spelling: string, found: string): string => `"${spelling}" leads to ${found}.`,

  // The health block
  health: 'Health:',
  versions: (plugin: string, claudeCode: string, system: string): string =>
    `- Versions: orchestra ${plugin}, Claude Code ${claudeCode}, ${system}`,
  tooOld: (version: string, floor: string): string =>
    `- Claude Code ${version} is older than ${floor}, the first release orchestra works with. Update Claude Code.`,
  folders: (data: string, cache: string): readonly string[] => [`- Data folder: ${data}`, `- Cache folder: ${cache}`],
  toolRefused: (operation: string, reason: string): string =>
    `- Claude Code did not take the tool "${operation}", so Claude cannot call it. You can type /orchestra:do ${operation}. It said: "${reason}"`,
  faults: ({ count, at, event, operation }: FaultCount): string =>
    `- Faults of orchestra's own: ${String(count)}, the last one ${moment(at)} ` +
    (operation === null ? `(${event})` : `in "${operation}" (${event})`),
  /** For a file a later orchestra wrote, `reason` is a whole sentence without the path. */
  fileUnreadable: ({ path, line, cause, reason }: Unreadable): string =>
    `- ${cause === 'newer' ? `${path}: ${reason}` : workTexts.unreadable(path, line, reason)}`,
  mode: (mode: string): string => `- Permission mode: ${mode}`,
  sandbox: '- The sandbox for shell commands is set to on in your settings.',
  window: (value: string): string => `- CLAUDE_CODE_AUTO_COMPACT_WINDOW is set to "${value}".`,
  notFound: (part: string, reason: string): string => `- Not known: ${part} (${reason})`,
  partVersions: 'the versions',
  partFaults: 'the faults',
  partFiles: 'the files that cannot be read',
  partValues: "what in orchestra's settings does not count",
  partSettings: "Claude Code's own settings",
  partRefusals: 'what Claude Code refused',
}
