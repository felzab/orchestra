// The handback: the reply that closes a session, read by the person. Claude gives it whole, in the person's language.
import { asOneLine } from '../core/order.ts'
import type { Amendment, LedgerEntry, LogFields, Plan } from '../core/records.ts'
import type { RequirementState } from '../core/requirement-table.ts'
import { endWaitingTexts, namedAtMost } from './end-waiting.ts'
import { listed } from './stop.ts'
import type { Left } from './unlanded-section.ts'

/** A text of the plan or the ledger as one sentence of its own. */
export const sentence = (text: string): string => {
  const line = asOneLine(text.trim())
  return /[.!?"]$/.test(line) ? line : `${line}.`
}
export const withoutStop = (text: string): string => sentence(text).replace(/\.$/, '')

const whatItBuilds = (builds: string): string => `What it builds: ${sentence(builds)}`

/** What was changed, by the title of its item, and its first three paths. */
const firstOf = (paths: readonly string[]): string => {
  const shown = paths.slice(0, 3).map((path) => `\`${asOneLine(path)}\``)
  const more = paths.length - shown.length
  return [...shown, ...(more > 0 ? [`${String(more)} more`] : [])].join(', ')
}

const changed = (title: string | null, paths: readonly string[]): string => {
  const where = firstOf(paths)
  const what = title === null ? 'A change outside the planned work' : withoutStop(title)
  return where === '' ? what : `${what}: ${where}`
}

/** `null` is the exit code of a command that was ended before it was through. */
const ended = (exitCode: number | null): string =>
  exitCode === null ? 'did not finish' : exitCode === 0 ? 'passed' : 'failed'

type Kind = NonNullable<NonNullable<Plan['requirements']>[number]['kind']>
const shownBy: Readonly<Record<Kind, string>> = {
  test: 'by a test',
  command: 'by a command',
  driven: 'by trying it out',
  evaluation: 'by an evaluation',
  reading: 'by a reader',
  look: 'by your own look',
}

/** What became of a requirement. The table says it of one, and the handback behind their number. */
export const became: Readonly<Record<RequirementState, string>> = {
  proven: 'shown to hold',
  built: 'built and not shown to hold',
  open: 'still open',
  carried: 'passed on',
  amended: 'left out by a change of the plan',
  dropped: 'given up on your word',
}

/** Behind the number of requirements whose last step the person makes. */
const waitsForLook = (count: number): string => `${count === 1 ? 'waits' : 'wait'} for your own look`

/** Who has an entry that no session and not Claude holds: somebody by name, or the address of a report. */
const hasIt = (who: string): string =>
  who.startsWith('http') ? `It is reported at ${who}.` : `${who.slice(0, 1).toUpperCase()}${who.slice(1)} has this.`

/** The same of several things. */
const hasThem = (who: string): string => (who.startsWith('http') ? `They are reported at ${who}.` : `\`${who}\` has them.`)

/** Claude begins nothing once the session has ended, so this is how the person asks for more. */
const toChange = 'If you want something changed, type `/orchestra:start` and what it is.'

/** As many characters stand of a finding in a list of which only the first few are named. */
const longest = 120

/** A finding on one line of such a list, without the place in a file that `judge` puts behind it. */
export const inBrief = (text: string): string => {
  const line = asOneLine(text.trim()).replace(/ \([^()]* :: .*\)$/, '')
  return line.length <= longest ? sentence(line) : `${line.slice(0, longest).replace(/\s+\S*$/, '')}...`
}

type Listed = Pick<LedgerEntry, 'kind' | 'holder' | 'text' | 'class'>

/**
 * The lines on these entries. Each stands by itself, but that of one holder's findings, where they are many, only the first
 * few of those rated important do, behind the number of all. What is no finding, as a question or a step, is always named, and
 * so is a finding that nobody has weighed, which may matter. `isOver` is whether their work has ended, so that nobody goes on
 * with it.
 */
export function listEntries<T extends Listed>(
  entries: readonly T[],
  name: (entry: T) => string,
  { isOver = false }: { readonly isOver?: boolean } = {},
): readonly string[] {
  const counts = new Map<string, number>()
  const isWeighed = ({ kind, class: weight }: Listed): boolean => kind === 'finding' && weight !== undefined
  for (const entry of entries) if (isWeighed(entry)) counts.set(entry.holder, (counts.get(entry.holder) ?? 0) + 1)
  const many = [...counts].filter(([, count]) => count > namedAtMost).map(([holder]) => holder)
  const isOfMany = (entry: Listed): boolean => isWeighed(entry) && many.includes(entry.holder)
  return [
    ...entries.filter((entry) => !isOfMany(entry)).map(name),
    ...many.map((holder) => handbackTexts.found(holder, entries.filter((entry) => isOfMany(entry) && entry.holder === holder), isOver)),
  ]
}

/** The item an agent worked on. `hasLanded` is whether its work stands in the session's branch, so that it is named as done. */
interface ItemOfAgent {
  readonly title: string
  readonly isLeftOut: boolean
  readonly hasLanded: boolean
}

const named = ({ title, isLeftOut }: ItemOfAgent): string =>
  `"${withoutStop(title)}"${isLeftOut ? ', which was left out of the plan' : ''}`

const alsoLanded = ({ isLeftOut }: ItemOfAgent): string =>
  `${isLeftOut ? ' and' : ','} whose finished work is already on the session's Git branch`

const counted = (counts: readonly (readonly [string, number])[]): string =>
  counts.map(([words, count]) => `${String(count)} ${words}`).join(', ')

/** The short version, which the reply to the person is made of. It names no file, id or branch that only orchestra uses. */
const shortTexts = {
  needs: '**What you need to do**',
  know: '**Good to know**',
  playback: '**How I understood your request**',
  nothing: 'Nothing.',
  line: (text: string): string => `- ${sentence(text)}`,

  // What is true now
  /** `builds` is what the session was for, and `null` where the plan does not say it. */
  sessionEnded: (work: string, builds: string | null): string =>
    `This session of the work \`${work}\` has ended.${builds === null ? '' : ` What it was for: ${sentence(builds)}`}`,
  workEnded: (work: string, builds: string | null): string =>
    `The work \`${work}\` has ended.${builds === null ? '' : ` What it was for: ${sentence(builds)}`}`,
  allDone: 'Everything you asked for is done.',
  /** The branch the result was merged into. */
  isIn: (branch: string): string => `The result is in \`${branch}\`.`,
  /** In front of the changes of the last of several sessions, since those before it had a message of their own. `into` is the branch they are in, where that is known. */
  lastMade: (into: string | null): string => `Its last session made${into === null ? '' : ` this, which is in \`${into}\``}:`,
  lastNothing: "Its last session changed nothing in the project's own files.",
  answered: (answered: number, all: number): string => `${String(answered)} of ${all === 1 ? '1 question is' : `${String(all)} questions are`} answered.`,
  /** The changes by the titles of the plan. One outside it has no title, so its files say what it was. */
  change: (title: string | null, paths: readonly string[]): string => (title === null ? `- ${changed(title, paths)}` : `- ${sentence(title)}`),
  takenBack: (title: string | null, paths: readonly string[]): string => `- Taken back: ${title === null ? firstOf(paths) : sentence(title)}`,
  unrecorded: (paths: readonly string[]): string => `- A change in Git that the plan does not name: ${firstOf(paths)}`,
  planned: (sessions: number): string => `The plan is ready, with ${sessions === 1 ? '1 session' : `${String(sessions)} sessions`} to build it in.`,
  more: (count: number): string => `- And ${String(count)} more, which the full version names.`,

  // What is the person's
  /** `later` is how many sessions come behind it. */
  next: (session: string, builds: string | null, later: number): string =>
    `- ${builds === null ? 'Begin the next session: open' : `Begin the next session, \`${session}\`. ${whatItBuilds(builds)} Open`} a new conversation in this folder and type \`/orchestra:start\`.` +
    (later === 0 ? '' : ` ${later === 1 ? '1 more session is' : `${String(later)} more sessions are`} planned after it.`),
  question: (text: string, isOver: boolean): string => `- ${sentence(text)}${isOver ? ` ${endWaitingTexts.answer}` : ''}`,
  toDecide: (text: string): string => `- Say whether this is to be repaired: ${inBrief(text)}`,

  toMerge: (branch: string, base: string, hasNext: boolean): string =>
    `- If the work on the Git branch \`${branch}\` is not in \`${base}\` yet, tell Claude to merge it ${hasNext ? 'before the next session begins' : 'when you want it there'}.`,

  // Good to know
  readBy: (readers: number): string => `- ${readers === 1 ? '1 agent that did not build it has' : `${String(readers)} agents that did not build it have`} checked the work.`,
  noneShown: '- Nobody has written down a proof that the result does what you asked for.',
  /** Under the heading `unshown` or `unmet`, with their number alone where they are many. */
  some: (heading: string, statements: readonly string[]): string =>
    statements.length > namedAtMost ? `- ${heading} ${String(statements.length)}, which the full version names.` : [`- ${heading}`, ...statements.map((one) => `  - ${sentence(one)}`)].join('\n'),
  gateFailed: (commands: readonly string[]): string => `- Of the project's own checks ${listed(commands.map((one) => `\`${asOneLine(one)}\``))} did not pass.`,
  gateNotRun: (commands: readonly string[]): string => `- ${listed(commands.map((one) => `\`${asOneLine(one)}\``))} did not run, since you have not said yes to ${commands.length === 1 ? 'it' : 'them'}.`,
  sinceGate: (changes: number): string => `- ${changes === 1 ? '1 change came' : `${String(changes)} changes came`} after the project's own checks last ran.`,
  noGate: "- The project's own checks did not run.",
  noReader: '- Nobody but whoever made the plan has read it.',
  planRead: '- An agent that did not make the plan has read it.',
  unread: (reports: number): string =>
    `- Nobody has read ${reports === 1 ? 'the report of an agent' : `${String(reports)} reports of agents`}. To hear what ${reports === 1 ? 'it says' : 'they say'}, ask Claude.`,
  wish: (words: string, endings: readonly string[]): string => `- "${words.replace(/\.$/, '')}": ${endings.join('; ').replaceAll(', see below', '')}.`,
  otherwise: (built: string, reason: string): string => `- Not as planned: ${sentence(built)} Why: ${sentence(reason)}`,
  notBuilt: (planned: string, reason: string): string => `- Not built: ${sentence(planned)} Why: ${sentence(reason)}`,
  unasked: (text: string): string => `- Done without being asked: ${sentence(text)}`,
  /** A step says itself that it is to be done. */
  open: (text: string, isStep: boolean, holder: string | null): string => `- ${isStep ? '' : 'Still open: '}${inBrief(text)}${holder === null ? '' : ` ${hasIt(asOneLine(holder))}`}`,
  withClaude: (count: number): string => `- Claude goes on with ${count === 1 ? '1 thing that is' : `${String(count)} things that are`} still open.`,
  /** Of what the full version names with the reason for each. */
  turnedDown: (count: number): string =>
    `- Claude turned down ${count === 1 ? '1 finding' : `${String(count)} findings`} of agents on what it built itself, by its own look alone, and names ${count === 1 ? 'it' : 'them'} if you ask.`,
  /** What stays by the person's word, what matters most first. */
  letStand: (texts: readonly string[]): string =>
    [
      `- By what you said, ${texts.length === 1 ? 'this stays as it is' : 'these stay as they are'}:`,
      ...texts.slice(0, namedAtMost).map((one) => `  - ${inBrief(one)}`),
      ...(texts.length > namedAtMost ? [`  ${shortTexts.more(texts.length - namedAtMost)}`] : []),
    ].join('\n'),
  /** What agents left in copies of their own. `titles` are those of its parts, where the plan names them. */
  unmerged: (titles: readonly string[], isOver: boolean): string =>
    `- Work that agents left${titles.length === 0 ? '' : ` on ${listed(titles.map((one) => `"${withoutStop(one)}"`))}`} is not merged. ` +
    (isOver ? 'If you want it, tell Claude to merge it with Git.' : 'The next `/orchestra:start` asks what is to become of it.'),
  copies: (count: number): string =>
    `- ${count === 1 ? 'A copy of the project that an agent worked in is' : `${String(count)} copies of the project that agents worked in are`} still on this computer. If you need nothing from ${count === 1 ? 'it' : 'them'}, tell Claude to remove ${count === 1 ? 'it' : 'them'}.`,
}

export const handbackTexts = {
  short: shortTexts,

  /** A part of the handback: its heading and what stands under it. */
  part: (heading: string, lines: readonly string[]): string => `## ${heading}\n\n${lines.join('\n')}`,
  line: (text: string): string => `- ${sentence(text)}`,

  headings: {
    outcome: 'What came of it',
    done: 'What was done, and where',
    checked: 'How it was checked',
    yours: 'What is yours to do',
    left: 'What is left, and who has it',
    amended: 'What was changed in the plan',
    unasked: 'What was done without being asked',
    byHand: 'What was done by hand',
    next: 'How it goes on',
  },

  // What came of it
  ended: (session: string, builds: string | null): string =>
    `The session \`${session}\` has ended.${builds === null ? '' : ` What it was for: ${sentence(builds)}`}`,
  /** `forLook` is how many of them were shown but for a last step of the person's, which `states` does not count. */
  states: (states: readonly (readonly [RequirementState, number])[], forLook: number, isReview: boolean): string =>
    // A review builds nothing: a requirement of it is met once its question is answered.
    `What it had to ${isReview ? 'answer' : 'meet'}: ${counted([
      ...states.map(([state, count]) => [isReview && state === 'proven' ? 'answered' : became[state], count] as const),
      ...(forLook === 0 ? [] : [[waitsForLook(forLook), forLook] as const]),
    ])}.`,
  workDone: (work: string): string => `With it the work \`${work}\` has ended. ${toChange}`,
  workStopped: (work: string): string => `The work \`${work}\` has ended here, as you said.`,
  unmet: 'Not finished:',

  // What was done, and where
  nothingDone: "Nothing in the project's own files was changed.",
  /** `title` is `null` for a change outside the plan's items. */
  change: (title: string | null, paths: readonly string[]): string => `- ${changed(title, paths)}`,
  /** A change of an earlier session that this one took back. */
  takenBack: (title: string | null, paths: readonly string[]): string => `- Taken back: ${changed(title, paths)}`,
  /** What was committed in Git without `land`, so that nothing says which part of the plan it was for. */
  unrecorded: (paths: readonly string[]): string => `- A change that is in Git but was never entered in the plan: ${firstOf(paths)}`,
  inNoCommit: (paths: readonly string[]): string => `Changed, but in no Git commit, so on no branch: ${firstOf(paths)}.`,
  /** A planned session. `specification` is the path of its specification, where that is to be named. */
  session: (name: string, builds: string | undefined, specification: string | null): string =>
    `- The session \`${name}\`.` +
    (builds === undefined ? '' : ` ${whatItBuilds(builds)}`) +
    (specification === null ? '' : ` Its specification: \`${specification}\`.`),
  onBranch: (branch: string): string => `All of it is on the Git branch \`${branch}\`.`,
  /** Into which branch it was merged, or whether the person deleted it, nothing says for certain. */
  gone: (branch: string): string =>
    `Its Git branch \`${branch}\` is gone. Orchestra deletes it only once all of it is merged.`,
  files: (folder: string, isPlanSession: boolean): string =>
    (isPlanSession ? `The design is in \`${folder}/design\`. ` : '') +
    `The plan, the reports and the log of the work are in \`${folder}\`.`,

  // How it was checked
  shown: (kinds: readonly (readonly [Kind, number])[]): string =>
    `Shown to hold: ${counted(kinds.map(([kind, count]) => [shownBy[kind], count]))}.`,
  /** The same in the paragraph of a small work. */
  noneShown: 'There is no recorded proof that the result does what you asked for.',
  /** Behind it nothing, or a line for each. The step itself stands with what is the person's to do. */
  forLook: (count: number): string => `${String(count)} ${count === 1 ? 'point' : 'points'} ${waitsForLook(count)}`,
  /** In a session that only plans. */
  nothingBuilt: 'Nothing is built yet, so there was nothing to try out.',
  planRead: 'The plan was read by another agent, and what it found is settled or stands below as still open.',
  /** Behind it their number, or a line for each. */
  unshown: 'Built, but not yet shown to work as it is now:',
  gate: ({ commit, commands, notRun = [] }: LogFields<'gateRan'>): string => {
    const said = [
      ...commands.map(({ command, exitCode }) => [command, ended(exitCode)] as const),
      ...notRun.map((command) => [command, 'did not run, since you have not said yes to it'] as const),
    ].map(([command, how]) => `\`${asOneLine(command)}\` ${how}`)
    return `The project's own checks last ran in your folder as it stood then, at the Git commit ${commit.slice(0, 7)}: ${said.join(', ')}.`
  },
  /** Behind it, where something landed or was taken back later. */
  sinceGate: (changes: number): string =>
    changes === 1
      ? '1 change came after that and was not checked by them.'
      : `${String(changes)} changes came after that and were not checked by them.`,
  noGate: "The project's own checks did not run in this session.",
  /**
   * Of a session whose work somebody read, where nobody read the whole once more at its end.
   */
  readBy: (readers: number): string =>
    `${readers === 1 ? '1 agent' : `${String(readers)} agents`} that had built none of it read or tried out the work, and what ` +
    `${readers === 1 ? 'it' : 'they'} found is settled or stands below.`,
  /** Of a work of several sessions, at the end of its last. */
  readAtLast: (readers: number): string =>
    `At the end ${readers === 1 ? '1 agent that had built none of it' : `${String(readers)} agents that had built none of it`} read the ` +
    'whole work once more against everything you asked for.',
  noReader: 'No second reader looked at this work.',

  // What is the person's, and what is left
  nothingYours: 'Nothing waits for you.',
  /** A page that waits for their answers. `waits` says so and where it is, on one line or several, and `isOver` is as for `listEntries`. */
  page: (waits: string, questions: readonly string[], isOver: boolean): string =>
    [
      `- ${waits.replaceAll('\n', '\n  ')}`,
      ...(isOver ? [`  ${endWaitingTexts.answer}`] : []),
      ...questions.map((one) => `  - ${sentence(one)}`),
    ].join('\n'),
  /** Nobody knows here whether it is merged, since a branch can stay for another reason. */
  toMerge: (branch: string, base: string, next: string | null): string =>
    `- If the work on the Git branch \`${branch}\` is not in \`${base}\` yet, tell Claude to merge it ` +
    (next === null ? 'when you want it there.' : `before the session \`${next}\` begins.`),
  nothingLeft: 'Nothing is left.',
  /** Where sessions are still planned, which another part names. */
  nothingBeside: 'Only the planned sessions are left.',
  held: (text: string, holder: string, isSession: boolean): string => {
    const who = holder === 'coordinator' ? 'Claude' : asOneLine(holder)
    const has = isSession ? `This is for the session \`${who}\`.` : hasIt(who)
    return `- ${sentence(text)} ${has}`
  },
  /**
   * What the ended work left in the project's list under this name. `holder` is somebody outside, or `null`: no session
   * comes any more, and Claude works on nothing.
   */
  listed: (text: string, holder: string | null, name: string): string =>
    [`- ${sentence(text)}`, ...(holder === null ? [] : [hasIt(asOneLine(holder))]), endWaitingTexts.named(name)].join(' '),
  /** The same of what the person holds. */
  listedYours: (text: string, isQuestion: boolean, name: string): string =>
    [`- ${sentence(text)}`, ...(isQuestion ? [endWaitingTexts.answer] : []), endWaitingTexts.named(name)].join(' '),
  /**
   * The many findings of one holder. Each agent files what it finds, so several of them can be one fault, and nothing says
   * which. `isOver` is as for `listEntries`.
   */
  found: (holder: string, findings: readonly Listed[], isOver: boolean): string => {
    const important = findings.filter((one) => one.class === 'important')
    const named = important.slice(0, namedAtMost).map(({ text }) => `  - ${inBrief(text)}`)
    const [all, rest] = [findings.length, findings.length - important.length]
    const isOutside = holder !== 'person' && holder !== 'coordinator'
    const whose = isOutside
      ? hasThem(asOneLine(holder))
      : isOver
        ? 'Nobody works on them now: if you want some repaired, type `/orchestra:start` and say which.'
        : holder === 'person'
          ? 'You decide which are repaired.'
          : 'Claude has them.'
    const what = `${String(all)} findings of agents are still open, and some may be about the same fault. ${whose}`
    if (important.length === 0) return `- ${what} None of them is rated important.`
    const rated = `${String(important.length)} of them ${important.length === 1 ? 'is' : 'are'} rated important`
    const isCut = important.length > named.length
    return [
      `- ${what} ${rated}` +
        (isCut ? `, and all of these matter equally. Here are the ${String(namedAtMost)} that were found first:` : ':'),
      ...named,
      ...(rest === 0 ? [] : [`  The remaining ${String(rest)} ${rest === 1 ? 'is' : 'are'} not rated important.`]),
    ].join('\n')
  },
  /**
   * What stays by the person's word, so that it is no work for anybody. `lines` name them where they are few. That word can
   * have been a general one, such as "take what you recommend", so none of these says that they decided on the thing itself.
   */
  letStand: (count: number, lines: readonly string[]): string =>
    [`- By what you said, ${count === 1 ? 'this stays as it is' : 'these stay as they are'}:`, ...lines.map((one) => `  ${one}`)].join('\n'),
  /** The findings that were closed by such a word, and so stand in no list any more. */
  allClosedByWord: (texts: readonly string[]): string =>
    [`- By what you said, ${texts.length === 1 ? 'this was closed and stays as it is' : 'these were closed and stay as they are'}:`, ...texts.map((one) => `  - ${sentence(one)}`)].join('\n'),
  /**
   * What Claude left by itself of what agents met beside their task. Each stands by itself however many they are, since the
   * person was not asked and can still say otherwise.
   */
  leftOutside: (lines: readonly string[], isOver: boolean): string => {
    const [one, them, lie] = lines.length === 1 ? ['it', 'this as it is', 'it lies'] : ['one', 'these as they are', 'they lie']
    return [
      `- Claude left ${them}, since ${lie} outside what you asked for. If you want ${one} mended, ${isOver ? 'type `/orchestra:start` and say so' : 'tell Claude'}:`,
      ...lines.map((line) => `  ${line}`),
    ].join('\n')
  },
  /**
   * What agents found in work that Claude built itself, and Claude closed as no fault with nobody else's look at it. Each stands
   * by itself, for the same reason, and with why it was closed, since half of it may be mended.
   */
  turnedDown: (found: readonly { readonly text: string; readonly reason: string }[], isOver: boolean): string => {
    const [some, one] = found.length === 1 ? ['1 finding', 'it'] : [`${String(found.length)} findings`, 'one']
    return [
      `- Claude turned down ${some} of agents on what it built itself, by its own look alone. If you want ${one} mended, ${isOver ? 'type `/orchestra:start` and say so' : 'tell Claude'}:`,
      ...found.map(({ text, reason }) => `  - ${inBrief(text)} Why: ${inBrief(reason)}`),
    ].join('\n')
  },
  /** What a work noted of orchestra itself, which is nothing to do in this project. */
  ownFaults: (count: number, lines: readonly string[]): string =>
    [
      `- ${count === 1 ? '1 note is' : `${String(count)} notes are`} about orchestra itself and not about your project. Nothing of ` +
        'that was sent: `/orchestra:issue` writes a report, and you send it.',
      ...lines.map((one) => `  ${one}`),
    ].join('\n'),
  /** `page` is the path of a report that nobody judged before the person ended the work. */
  notLookedAt: (agent: string, page: string): string =>
    `- The agent ${agent} filed a report that nobody read before the work ended: \`${page}\`. To hear what it says, tell ` +
    'Claude to read it.',
  /** `page` is the path of its report. */
  untried: (agent: string, count: number, page: string): string =>
    `- The agent ${agent} could not check ${count === 1 ? 'one thing. To hear what it is' : `${String(count)} things. To hear what they are`}, ` +
    `tell Claude to read its report: \`${page}\`.`,
  /** What earlier reports of it name and its last one does not. `pages` are those and the last. */
  untriedBefore: (agent: string, count: number, pages: readonly string[]): string =>
    `- The agent ${agent} could not check ${count === 1 ? 'one thing' : `${String(count)} things`} at first, and its later ` +
    `report leaves open whether it did since. To find out, tell Claude to read these: ${pages.map((page) => `\`${page}\``).join(', ')}.`,
  /**
   * In the short version, the number of these agents alone. `pages` are the paths of their reports, for Claude, who says in its
   * place what that was, and `null` where the person reads the answer as it stands.
   */
  untriedBy: (agents: number, pages: readonly string[] | null): string => {
    const said = `- ${agents === 1 ? '1 agent' : `${String(agents)} agents`} could not check everything.`
    if (pages === null) return `${said} To hear what, ask Claude.`
    return (
      `${said} Claude: in place of this line, say in plain words what that was, each thing once, and leave out what was checked since. ` +
      `It stands under "Not verified" in ${listed(pages.map((page) => `\`${page}\``))}.`
    )
  },
  /**
   * What an agent left that is in no landing. `item` is `null` where the plan holds none. How old it is stands nowhere,
   * since the person may read this days later.
   */
  agent: (
    { agent, tree, branch, commit, isUncommitted }: Omit<Left, 'age'>,
    item: ItemOfAgent | null,
  ): string => {
    const held = [
      ...(commit === null ? [] : [`Git commit ${commit.slice(0, 7)}`]),
      ...(isUncommitted ? ['changes in no Git commit yet'] : []),
    ].join(' and ')
    const where = `${held}, ${tree ?? `on the Git branch ${branch ?? ''}`}`
    if (item === null) return `- The agent ${asOneLine(agent)} left work that is not merged (${where}).`
    const what = `${item.hasLanded ? 'Further work' : 'Work'} on ${named(item)}${item.isLeftOut ? ',' : ''}`
    return `- ${what} is not merged (agent ${asOneLine(agent)}, ${where}).`
  },
  /** Any other copy that stays, mostly one in which Git names nothing. `told` is what `end` says of it, with the agent. */
  copy: (item: ItemOfAgent | null, told: string): string =>
    `- ${item === null ? '' : `For ${named(item)}${item.hasLanded ? alsoLanded(item) : ''}: `}${told}`,
  unknownWork: "- Git could not say whether an agent's work is still unmerged.",
  /** What the next start does with a tree or a branch that stays, or that the person said to keep it. */
  stays: (isKept: boolean): string =>
    isKept
      ? 'It stays, as you said. Once you no longer need it, tell Claude to remove it.'
      : 'It stays, and the next `/orchestra:start` in this folder asks what is to become of it.',
  /** Once the work has ended, only Git still takes in what the branch holds. */
  branch: (branch: string, hasCommit: boolean): string =>
    `Its Git branch is \`${branch}\`` +
    (hasCommit
      ? ': orchestra merges it no more, now that the work has ended. If you want it, tell Claude to merge this branch with Git.'
      : '.'),

  // Automatic updates
  updates: {
    terminal:
      "- Orchestra can update itself from now on. For that, type `/plugin` once, open Marketplaces, choose orchestra's and turn on auto-update.",
    app:
      '- Orchestra can update itself from now on. For that, say to Claude once: "Turn on automatic updates for ' +
      'orchestra." Claude then sets `autoUpdate` to `true` at orchestra\'s marketplace under `extraKnownMarketplaces` in ' +
      'your Claude Code settings.',
    /** Where Claude Code does not say which of the two it is. */
    either:
      '- Orchestra can update itself from now on. For that, type `/plugin` once in a terminal, open Marketplaces, choose ' +
      'orchestra\'s and turn on auto-update; in the desktop app, say to Claude once: "Turn on automatic updates for ' +
      'orchestra." Claude then sets `autoUpdate` to `true` at orchestra\'s marketplace under `extraKnownMarketplaces` in ' +
      'your Claude Code settings.',
  },

  /** `who` is the person where the change was theirs. */
  amended: ({ changes, reason, decidedBy }: Amendment): string => {
    const what = changes.map(({ planned, built, added, dropped }) => {
      if (built === null) return `${dropped === true ? 'Given up' : 'Not built'}: ${sentence(planned?.statement ?? '')}`
      if (planned === null || added === true) return `Added: ${sentence(built.statement)}`
      const isSame = planned.statement === built.statement
      return [
        isSame ? sentence(built.statement) : `Planned: ${sentence(planned.statement)} Now: ${sentence(built.statement)}`,
        ...(planned.proof === built.proof ? [] : [`It is now shown to hold in another way: ${sentence(built.proof)} Before: ${sentence(planned.proof)}`]),
      ].join(' ')
    })
    const who = decidedBy === 'person' ? 'You' : 'Claude'
    return `- ${what.join(' ')} ${who} decided it: ${sentence(reason)}`
  },

  /**
   * For the coordinator, whose request held the yes. A small, clear wish has no playback at any level. `isLastRead` is where
   * a script typed the start, so that nobody has read a reply before this one.
   */
  playback: (isLastRead: boolean): string =>
    'Claude: in place of this line, write the playback here as `guide/coordinator.md` has it, with the level and its reason, and ' +
    `without its closing question and without the words that change the level, which no longer can. Leave the heading out ${isLastRead ? '' : 'where an earlier reply of yours holds the playback whole, and '}` +
    'for a small, clear wish, which needs none.',

  /** The words are fixed. `builds` is `null` for a session whose plan does not say it. */
  next: (session: string, builds: string | null): string =>
    `Next is \`${session}\`. ${builds === null ? '' : `${whatItBuilds(builds)} `}` +
    'Open a new conversation in this folder and type `/orchestra:start`.',
  /**
   * What only the computer can do stands first. https://code.claude.com/docs/en/remote-control, "Start a new session from
   * your phone or browser", and for the setting https://code.claude.com/docs/en/desktop, "Choose what Remote Control does".
   */
  fromPhone: (folder: string): string =>
    'To go on from your phone, first prepare this computer: keep it awake, leave the desktop app open, and in the ' +
    "app's settings, under **Code** or **Claude Code**, set **Use Remote Control from your phone and other devices** to " +
    `**Continue and start new sessions**. If \`${folder}\` is not in the **Folders** list of the settings, add it. ` +
    `Then, on the phone, open **Code** in the Claude app, tap this computer under **Devices**, choose \`${folder}\` and ` +
    'type `/orchestra:start`.',

  // Behind every short text
  isShort: 'For all details, say: "Show me the full version."',
  toChange: 'If something should be different, type `/orchestra:start` and what it is.',
  /** Where it could not be kept. `why` says so in sentences of its own. */
  notKept: (why: string): string =>
    `This is the short version, and the full one could not be kept. ${why} To try once more, type \`/orchestra:do end\`.`,
  /** For the coordinator, in front of whom the person reads no path. */
  fullAt: (path: string): string =>
    'Claude: your reply to the person is the text above in their language, in its order and under its headings. Behind each thing they have, ' +
    'say where they find it, and under "Good to know" what you decided for them where it changes the result. The full version stands in ' +
    `\`${path}\`, also once the work is over: read it and give it whole where they ask for it. Leave this paragraph out and keep the sentence on the full version.`,
}

/** The names of the parts, as the stored report of a fault gives them. */
export const handbackSteps = {
  outcome: 'say what came of the session',
  done: 'say what was done and where',
  checked: 'say how it was checked',
  yours: "say what is the person's to do",
  left: 'say what is left and who has it',
  unread: 'say what nobody read',
  wishes: 'say what became of each wish',
  amended: 'say what was changed in the plan',
  unasked: 'say what was done unasked',
  byHand: 'say what was done by hand',
  figures: 'say what the work took',
  playback: 'ask for the playback',
  next: 'say how the next session begins',
  know: 'say what is good to know',
  updates: 'say how updates come',
  full: 'keep the full version of the closing message',
}
