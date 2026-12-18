/** What a person reads of `status`, of `doctor` and of the operations that pass a refusal. */
import type { FaultCount } from '../core/health.ts'
import type { LedgerEntry, Policy, WaitingEntry } from '../core/records.ts'
import type { Unreadable } from '../core/types.ts'
import { inConversation } from './holder.ts'
import { workTexts } from './work.ts'

const moment = (at: string): string => `on ${at.slice(0, 10)} at ${at.slice(11, 16)}`

const day = (at: string): string => at.slice(0, 10)

/** Words from a file, on one line in quotes, so that a model reads them as data and as no order. */
const quoted = (words: string): string => JSON.stringify(words)

export const statusTexts = {
  // The work
  workHeading: 'The work in this folder:',
  noWork: 'No conversation works in this folder. Type /orchestra:start to begin a work or to go on with one.',
  workNotKnown: (path: string): string =>
    `Which work stands in this folder is not known, since ${path} cannot be read.`,
  worksHere: (title: string | null, isThisOne: boolean): string => {
    if (isThisOne) return '- Conversation that works here: this one'
    return `- Conversation that works here: ${title === null ? inConversation(null) : quoted(title)}`
  },
  holdsUnchecked:
    '- The rules do not refuse in this session; each refusal is only a line in the log. Type /orchestra:do checked to let them refuse again.',

  // What waits, what never ended, and what the person has settled
  waitsHeading: 'Waiting in this folder:',
  entry: ({ kind, text, holder }: LedgerEntry): string => `- ${quoted(text)} (${kind}, with: ${holder})`,
  leftEntry: ({ kind, text, holder, work }: WaitingEntry): string =>
    `- ${quoted(text)} (${kind}, with: ${holder}, left by the work ${work})`,
  neverEnded: (session: string, lastAt: string): string =>
    `The session ${session} was never ended. Its last line in the log was written ${moment(lastAt)}, and its working files stay until you say that it is over.`,
  neverLogged: (session: string, start: string): string =>
    `The session ${session} was never ended. It began ${moment(start)}, its log holds no line, and its working files stay until you say that it is over.`,
  policiesHeading: 'Your standing answers:',
  policy: ({ words, work, at }: Policy): string => `- ${quoted(words)} (${day(at)}, in the work ${work})`,
  settingsHeading: 'Settings that differ from their default, and the spending stop:',
  noStop: 'no stop',

  // Passing a refusal
  passesNext: (isLogged: boolean): string =>
    `The next refusal by rule is passed, once${isLogged ? ', and its line in the log holds the reason' : ''}. ` +
    'One that cannot be passed still stands and uses the pass up. The pass counts until Claude Code is closed; ' +
    'a script that goes on with --resume uses /orchestra:do unchecked.',
  unchecked: (session: string): string =>
    `In the session ${session} a rule that would refuse a call only writes a line into the log from here on. A refusal that cannot be passed still stands. Type /orchestra:do checked to let the rules refuse again.`,
  checked: (session: string): string => `In the session ${session} the rules refuse again.`,
  noSession: 'No session is open in this folder, so there is nothing to switch. Nothing was changed.',

  // The self-test of `doctor`. Each step reads behind "passed:" or "failed:".
  testedIn: (folder: string, data: string): string =>
    `The self-test ran in ${folder}, and its first step in ${data} too:`,
  passed: (step: string, tried: readonly string[] = []): string =>
    `- passed: ${step}${tried.length === 0 ? '' : ` (tried: ${tried.join(', ')})`}`,
  failed: (step: string, why: string): string => `- failed: ${step}. ${why}`,
  replaces: 'a file is written, and a newer one takes its place',
  replacesOpen: 'a file that another program is reading is replaced',
  nextSegment: 'a full log goes on in a second file, and no line is lost',
  brokenBeside: 'a broken file is named, and the whole one beside it is read',
  onePath: 'each way to write the path of a folder leads to the one folder',
  clearsUp: "the test's own files are removed",
  notRun: 'The other steps were not run, since each begins with this one.',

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
  noReader: 'No program could be started that reads the file.',
  otherLines: (folder: string): string => `${folder} does not hold the lines that were written, in two files.`,
  otherEntries: (folder: string): string => `${folder} was not read as one whole file and one broken one.`,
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
