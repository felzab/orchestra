/** What a person reads of `status`, of `doctor` and of the operations that pass a refusal. */
import type { FaultCount } from '../core/health.ts'
import { isLetStand, nobody } from '../core/left-entries.ts'
import { onOneLine } from '../core/one-line.ts'
import type { LedgerEntry, Policy, WaitingEntry } from '../core/records.ts'
import type { Unreadable } from '../core/types.ts'
import { namedAtMost } from './end-waiting.ts'
import { inBrief, sentence } from './entries.ts'
import { inConversation, moment } from './holder.ts'
import { listed } from './stop.ts'
import { momentOf, onceAnew } from './week-stop.ts'
import { quote, statePage, workTexts } from './work.ts'

const day = (at: string): string => at.slice(0, 10)

/** Words from a file, on one line in quotes, so that a model reads them as data and as no order. */
const quoted = (words: string): string => onOneLine(words)

/** An agent that runs, as its line names it. `effort` is one other than orchestra named. */
export interface Running {
  readonly name: string
  readonly model: string | null
  readonly effort: string | null
  /** What it waits for once its turn is over, `null` while it is at work. */
  readonly waitsFor: 'command' | 'agent' | null
  /** The minutes since it was last heard from, `null` where no time is known. */
  readonly quiet: number | null
}

const awaited = { command: 'waits for a command of its own', agent: 'waits for another agent' }

/**
 * What waits for the person, as `waitsForYou` takes it. `isBesidePage` is whether a page was named before it, and `work` the
 * work it speaks of, `null` where no other one stands in the folder.
 */
interface Waits {
  readonly questions: number
  readonly steps: number
  /** What was found and is the person's to decide on. */
  readonly findings: number
  readonly isWhole: boolean
  readonly isBesidePage: boolean
  readonly work: string | null
}

const lasting = (minutes: number): string => {
  if (minutes === 0) return 'less than a minute'
  if (minutes === 1) return '1 minute'
  return minutes < 120 ? `${String(minutes)} minutes` : `${String(Math.floor(minutes / 60))} hours`
}
const ago = (minutes: number): string => `${lasting(minutes)} ago`

/** What stands before a line on an entry. `id` is `null` for the person who typed the command, who reads no id. */
const mark = (id: string | null): string => (id === null ? '- ' : `- ${id}: `)

/** What a dispatch or a message waits for, by its ledger entry's trigger. */
const until = (trigger: string | null): string => {
  if (trigger === null) return ''
  if (trigger === 'slot') return ', until a place among the agents at work is free'
  if (trigger === 'go-on') return ', until you go on'
  if (trigger === 'reset') return ', held at your weekly stop'
  return `, until ${quoted(trigger)}`
}

/** The kinds of an entry as the person who typed the command reads them. Any other is a plain word as it stands. */
const plainKinds: Readonly<Record<string, string>> = {
  finding: 'something found',
  action: 'to do',
  step: 'to do',
  upstream: 'a fault in a program this project uses',
}

const plainKind = (kind: string): string => plainKinds[kind] ?? kind

/** Who has an entry, or that the person let it stand and it waits for nobody. */
const whoHas = (entry: LedgerEntry, ofClaude: string): string => {
  if (isLetStand(entry)) return entry.holder === nobody ? 'left as it is by Claude, since it lies outside what you asked for' : 'left as it is, as you decided'
  return entry.holder === 'coordinator' ? ofClaude : entry.holder === 'person' ? 'waits for you' : `with: ${entry.holder}`
}

const leftWords = (entry: WaitingEntry, isPlain = false): string => {
  const { kind, text, work, note } = entry
  const has = whoHas(entry, 'for Claude, once you say so')
  return `${quoted(text)} (${isPlain ? plainKind(kind) : kind}, ${has}, left by the work ${work})${note === undefined ? '' : `, with the note ${quoted(note)}`}`
}

/** Names of works in a sentence, and of many the first few and the number of the rest. */
const namesOf = (works: readonly string[]): string => {
  const named = works.slice(0, namedAtMost).map((work) => `"${work}"`)
  const rest = works.length - named.length
  return listed([...named, ...(rest === 0 ? [] : [`${String(rest)} more`])])
}

/** What the person who typed `status` alone reads: what is true, what waits for them, what comes next. No id, no path and no word of orchestra's own. */
const shortTexts = {
  isOpen: (work: string): string => `The work "${work}" is not finished yet.`,
  /** The other works of the folder. A start alone goes on with the one that this conversation has. */
  others: (works: readonly string[]): string =>
    `${works.length === 1 ? 'The work' : 'The works'} ${namesOf(works)} in this folder ${works.length === 1 ? 'is' : 'are'} not finished. ` +
    `To go on with ${works.length === 1 ? 'it' : 'one of them'}, type \`/orchestra:start\` and its name.`,
  notKnown: "Which work stands in this folder is not known, since one of orchestra's files cannot be read.",

  needs: '**What I need from you**',
  /** `isHere` is whether this conversation holds the work, and `isAlone` whether no other one stands in the folder. */
  nothing: (isHere: boolean, isAlone: boolean): string => `Nothing${isAlone ? '' : ' for this work'}${isHere ? '' : ' that this conversation knows of'}.`,
  /** Each on its number, the lines behind the first beneath it. */
  need: (text: string, index: number): string => `${String(index + 1)}. ${text.replaceAll('\n', '\n   ')}`,
  /** `work` is the ended work that left it, and `null` for the one at hand. */
  of: (text: string, work: string | null): string => `${sentence(text)}${work === null ? '' : ` (from the work "${work}")`}`,
  /** Something a check found, which they decide on. */
  toDecide: (text: string, work: string | null): string => `Say whether this is to be repaired: ${shortTexts.of(inBrief(text), work)}`,
  manyToDecide: (count: number, important: number): string =>
    `Say which of ${String(count)} things that checks found are to be repaired` +
    `${important === 0 ? '' : `; ${important === count ? 'all' : String(important)} of them ${important === 1 ? 'is' : 'are'} important`}. Claude names them if you ask.`,
  /** What ended works left with Claude. */
  onceSaid: (texts: readonly string[]): string => {
    const [text = ''] = texts
    return texts.length === 1
      ? `Say whether Claude is to see to this, which is left from work that has ended: ${inBrief(text)}`
      : `Say whether Claude is to see to the ${String(texts.length)} things left from work that has ended. The details name them.`
  },
  /** Of the agents at work that give no sign, the one that was heard from last. */
  noSign: (minutes: number): string => `Ask Claude to look at an agent at work: no sign has come for ${lasting(minutes)}.`,
  isStopped: 'Type `/orchestra:start` to go on: you stopped the work, and nothing new starts before.',
  weekAnew: 'Write Claude a message to go on: the week has begun anew.',
  weekHolds: (share: number, stop: number, resetsAt: string | null): string =>
    `Your weekly stop of ${String(stop)} % holds the work back, with ${String(share)} % of the week used: write Claude a message once the week ` +
    `begins anew${resetsAt === null ? '' : ` on ${momentOf(resetsAt, ' at ')}`}${share < 100 ? ', or "run to the limit" to go on now' : ''}.`,
  notAll: 'There may be more: something could not be read.',
  notAnyKnown: 'Whether anything waits for you is not known, since something could not be read.',

  next: '**What happens next**',
  /** Behind the sentence that another conversation has the work. */
  goOnHere: 'To go on in this one, type /orchestra:start.',
  notKnownWhoWorks: 'Whether another agent is at work is not known.',
  nobodyWorks: 'Nobody is working at the moment.',
  onceDone: 'Once you have seen to that, the work goes on.',
  writeOn: 'The work goes on with your next message.',
  weekByItself: (share: number, stop: number, resetsAt: string): string =>
    `Your weekly stop of ${String(stop)} % holds the work back, with ${String(share)} % of the week used: it goes on by itself on ` +
    `${momentOf(resetsAt, ' at ')}, if this computer is on and this conversation open${share < 100 ? ', or now if you tell Claude "run to the limit"' : ''}.`,
  ownFault: 'Orchestra itself had a fault: `/orchestra:issue` writes a report of it, which you send.',
  unsound: "Something is wrong with orchestra's files or settings, or with the version of Claude Code: the details say what.",
}

export const statusTexts = {
  /** What a typed `status` says without `full`. */
  short: shortTexts,

  // What the person who typed the command reads first
  /**
   * A page with questions, on lines of its own. `link` is its address, and `file` its file where that is needed, each `null`
   * where it is not known. `isHere` is whether this conversation holds the work, `isOfEarlier` whether another session than the
   * newest one built the page, `isWhole` whether each answer in the chat that orchestra has could be read, and
   * `mayBeAnswered` whether one could be unknown to it, so that the sentence has to be true then too: Claude passes it on
   * word for word.
   */
  pageWaits: (
    count: number,
    link: string | null,
    file: string | null,
    {
      isHere,
      isOfEarlier,
      isWhole,
      mayBeAnswered,
    }: { readonly isHere: boolean; readonly isOfEarlier: boolean; readonly isWhole: boolean; readonly mayBeAnswered: boolean },
  ): string => {
    const [noun, verb] = count === 1 ? ['question', 'waits'] : ['questions', 'wait']
    const questions = `${String(count)} ${noun}${isOfEarlier ? ' from an earlier session' : ''}`
    const waits = `${isWhole ? '' : 'Up to '}${questions} ${verb} for you on`
    const unless = mayBeAnswered ? `, unless you have already answered ${count === 1 ? 'it' : 'them'} in the chat` : ''
    const place = link ?? file
    return [
      place === null
        ? `${waits} a page${unless}. If you no longer find it, ask Claude for it${isHere ? '' : ' in the conversation the work belongs to'}.`
        : `${waits} this page${unless}: ${place}`,
      ...(link === null || file === null ? [] : [`If it shows older questions, open this file on your computer instead: ${file}`]),
      ...(mayBeAnswered && count > 1 ? ['If you have answered only some of them there, tell Claude the others there too.'] : []),
    ].join('\n')
  },
  /** `isWhole` is whether every file was read that could name more. */
  waitsForYou: ({ questions, steps, findings, isWhole, isBesidePage, work }: Waits): string | null => {
    const parts = [
      ...(questions === 0 ? [] : [`${String(questions)} question${questions === 1 ? '' : 's'}`]),
      ...(steps === 0 ? [] : [`${String(steps)} ${steps === 1 ? 'thing' : 'things'} to do`]),
      ...(findings === 0 ? [] : [`${String(findings)} ${findings === 1 ? 'finding' : 'findings'} to decide on`]),
    ]
    if (parts.length > 0) {
      const waits = `${listed(parts)} ${questions + steps + findings === 1 ? 'waits' : 'wait'} for you${isBesidePage ? ' as well' : ''}.`
      return isWhole ? waits : `At least ${waits}`
    }
    if (!isWhole) return `Whether ${isBesidePage ? 'anything else' : 'a question'} waits for you is not known.`
    return isBesidePage ? null : `No question${work === null ? '' : ` of the work "${work}"`} waits for you.`
  },
  /** How many agents run, each to check the work. `isWhole` is as for `waitsForYou`. */
  atWork: (count: number, isWhole: boolean): string => {
    if (count === 0) return isWhole ? 'No agent is at work now.' : 'Whether an agent is at work is not known.'
    const who = count === 1 ? 'one agent is at work: it checks' : `${String(count)} agents are at work: they check`
    return `${isWhole ? who.replace(/^one/, 'One') : `At least ${who}`} the work.`
  },
  /** Only the conversation that works here knows its agents. */
  atWorkThere: (work: string, title: string | null): string =>
    `The work "${work}" belongs to ${inConversation(title)}. To see whether an agent is at work, type /orchestra:status there.`,
  /** Behind a sentence that says "at least" or "not known". */
  notAllRead: 'Something could not be read, and a line below says what.',
  anotherAgent: 'another agent',
  /** What the person reads in place of an agent's name. */
  anAgent: 'an agent that checks the work',

  // Without the program. The page does not lie in the person's folder.
  readStateFiles: `Read the state files that docs/state.md names (${statePage})`,

  /** Behind the short version, which the person gets. */
  isShort: 'All details: `/orchestra:status full`',
  /** Behind that at a start, whose lines Claude reads and passes on. */
  forPerson:
    'Claude: these lines are for the person, and "you" in them is the person. Call `status` for each entry with its name, by which `settle` closes it.',
  fullField: 'True for everything in detail. Only the person who types the command gets the short version without it.',

  // The work
  workHeading: 'The work in this folder:',
  noWork: 'No conversation works in this folder. Type /orchestra:start to begin a work or to go on with one.',
  /** In place of it, where the folder's last work is over. */
  workEnded: (work: string, at: string): string =>
    `The work "${work}" ended ${moment(at)}. Type /orchestra:start for something new.`,
  /** The same where it goes on with a further stage, of which `nextStage` tells. */
  stageEnded: (work: string, at: string): string => `A stage of the work "${work}" ended ${moment(at)}.`,
  /**
   * Of a work whose next stage is still to be built. `stage` is in the person's words or Claude's, so it stands
   * quoted. `isAlone` is whether no other work waits in the folder, since a start goes on with that one.
   */
  nextStage: (work: string, stage: string, isAlone: boolean): string =>
    `The work "${work}" has a next stage. ` +
    `${isAlone ? 'To begin it, type `/clear` and then `/orchestra:start`. If you no longer want it, say so then.' : 'Once no other work waits in this folder, `/orchestra:start` names it, and you say whether it begins.'} ` +
    `What it builds, as it was written down:\n${quote(stage)}`,
  workNotKnown: (path: string): string =>
    `Which work stands in this folder is not known, since ${path} cannot be read.`,
  worksHere: (title: string | null, isThisOne: boolean): string =>
    `- Conversation that works here: ${isThisOne ? 'this one' : `${inConversation(title)}. ${shortTexts.goOnHere}`}`,
  /** That the person's stop stands. */
  stopStands: 'Nothing new starts until you go on: type /orchestra:start.',
  /** That the week holds new agents back: at the stop, or once it has begun anew. Nothing can go on past 100. */
  weekHolds: (share: number, stop: number, resetsAt: string | null, isByItself: boolean): string => {
    if (share < stop) return 'The week has begun anew, and what is left waits for you: write Claude a message and it goes on.'
    const anew =
      resetsAt === null
        ? ''
        : isByItself
          ? ` ${onceAnew(resetsAt)}, the work goes on by itself, if this computer is on and this conversation open.`
          : ` The week begins anew on ${momentOf(resetsAt, ' at ')}, and a message of yours then lets the work go on.`
    const way = share < 100 ? ' To go on now all the same, tell Claude "run to the limit".' : ''
    return `New agents wait: ${String(share)} % of your weekly limit is used, and your stop is ${String(stop)} %.${anew}${way}`
  },
  holdsPass: '- The next refusal by rule is passed, once, since the operation "override" was called.',

  // What waits, and what the person has settled
  waitsHeading: 'Waiting in this folder:',
  entry: (entry: LedgerEntry, isPlain = false): string => {
    const { id, kind, text } = entry
    return `${mark(isPlain ? null : id)}${quoted(text)} (${isPlain ? plainKind(kind) : kind}, ${whoHas(entry, 'Claude has it')})`
  },
  /** Of a work that has ended, so nobody is at it. */
  leftEntry: (entry: WaitingEntry): string => `- ${entry.work}-${entry.id}: ${leftWords(entry)}`,
  plainLeftEntry: (entry: WaitingEntry): string => `- ${leftWords(entry, true)}`,
  /** The heading of the same in the view of a start, which Claude reads. */
  letStand:
    'Left as they are, by the decision of the person or, with the holder nobody, by Claude since they lie outside the request, so nobody has to do anything about them:',
  policiesHeading: 'What you have said yes to, for later sessions too:',
  /** `here` is the folder the person typed the command in, `null` where Claude called. */
  policy: ({ words, question, workspace, work, at }: Policy, here: string | null = null): string => {
    const folder = here === null ? `the folder ${workspace}` : workspace === here ? 'this folder' : 'another folder'
    return `- ${quoted(words)} (${day(at)}, in the work ${work}, for ${folder}), for the command ${quoted(question)}`
  },

  // The agents of the work at hand
  agentsHeading: 'Agents of this work:',
  running: ({ name, model, effort, waitsFor, quiet }: Running): string =>
    `- ${name}` +
    (model === null ? '' : ` on ${model}`) +
    (effort === null ? '' : ` at effort ${effort}`) +
    `, ${waitsFor === null ? 'at work' : awaited[waitsFor]}${quiet === null ? '' : `; last heard from ${ago(quiet)}`}`,
  waitsToStart: (id: string | null, name: string, trigger: string | null): string =>
    `${mark(id)}${name} waits to start${until(trigger)}`,
  messageWaits: (id: string | null, name: string, trigger: string | null): string =>
    `${mark(id)}A message to ${name} waits${until(trigger)}`,
  startsAgain: (id: string | null, name: string): string =>
    `${mark(id)}${name} was held by your stop, which is lifted now, and starts once new agents may`,
  sentAgain: (id: string | null, name: string): string =>
    `${mark(id)}A message to ${name} was held by your stop, which is lifted now, and is sent once new agents may start`,
  stoppedAgent: (name: string, successor: string | null): string =>
    `- ${name} was stopped before it answered` +
    (successor === null ? '' : `; ${successor} takes its work up`),
  failedAgent: (name: string): string => `- ${name} ended with an error and was not continued`,
  /** Closes the section once where a line names an agent that no longer runs and that nobody took up. */
  goOnWithLeft: 'To go on with the work of an agent that no longer runs, tell Claude so.',

  // Passing a refusal
  passesNext: (isLogged: boolean): string =>
    `The next refusal by rule is passed, once${isLogged ? ', and its line in the log holds the reason' : ''}. ` +
    'One that cannot be passed still stands and uses the pass up. The pass counts in this conversation until you clear or leave it, or close Claude Code.',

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
  versionsAre: '- Versions: ',
  versions: (plugin: string, claudeCode: string, system: string): string =>
    `${statusTexts.versionsAre}orchestra ${plugin}, Claude Code ${claudeCode}, ${system}`,
  tooOld: (version: string, floor: string): string =>
    `- Claude Code ${version} is older than ${floor}, the first release orchestra works with. Update Claude Code.`,
  folders: (data: string, cache: string): readonly string[] => [`- Data folder: ${data}`, `- Cache folder: ${cache}`],
  toolRefused: (operation: string, reason: string): string =>
    `- Claude Code did not take the tool "${operation}", so Claude cannot call it. You can type /orchestra:do ${operation}. It said: "${reason}"`,
  faultsAre: "- Faults of orchestra's own: ",
  faults: ({ count, signature, at, event, operation }: FaultCount): string =>
    `${statusTexts.faultsAre}${String(count)}, the last one ${moment(at)} ` +
    (operation === null ? `(${event})` : `in "${operation}" (${event})`) +
    `. To report it, type /orchestra:issue (fault ${signature}).`,
  /** For a file a later orchestra wrote, `reason` is a whole sentence without the path. */
  fileUnreadable: ({ path, line, cause, reason }: Unreadable): string =>
    `- ${cause === 'newer' ? `${path}: ${reason}` : workTexts.unreadable(path, line, reason)}`,
  modeIs: '- Permission mode: ',
  mode: (mode: string): string => `${statusTexts.modeIs}${mode}`,
  sandbox: '- The sandbox for shell commands is set to on in your settings.',
  windowIs: '- CLAUDE_CODE_AUTO_COMPACT_WINDOW is set to ',
  window: (value: string): string => `${statusTexts.windowIs}"${value}".`,
  notFound: (part: string, reason: string): string => `- Not known: ${part} (${reason})`,
  partVersions: 'the versions',
  partFaults: 'the faults',
  partFiles: 'the files that cannot be read',
  partValues: "what in orchestra's settings does not count",
  partSettings: "Claude Code's own settings",
  partRefusals: 'what Claude Code refused',
}
