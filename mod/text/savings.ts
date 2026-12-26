// What the coordinator reads of a session that takes more than it needs, and what a reader of its plan for savings gets.
import type { Likely } from '../core/likely.ts'
import { listed } from './stop.ts'

const times = (ratio: number, what: string): string => `${ratio.toFixed(1)} times the ${what}`

/** Each names what was seen, in which job or parts, and the one step to take. */
export const wasteTexts = {
  /** Each ratio is `null` where it is no sign. */
  dear: (job: string, { minutes, use }: { readonly minutes: number | null; readonly use: number | null }, calls: number): string => {
    const taken = [minutes === null ? [] : times(minutes, 'minutes'), use === null ? [] : times(use, 'usage')].flat()
    return (
      `An agent with the job ${job} takes ${listed(taken)} that one took in the session before, and ` +
      `${String(calls)} more are still to go out. Look for the cause in their reports and change the orders still to come, ` +
      'without taking away a check, a review or a reading.'
    )
  },
  grown: (before: number, now: number, items: readonly string[]): string =>
    `The plan has grown from ${String(before)} parts to ${String(now)}, and ${listed(items)} ` +
    `${items.length === 1 ? 'rests' : 'rest'} on derived requirements alone. Decide for each whether it repairs something, is ` +
    'needed, or is for the person to decide, and ask them about those of the last kind.',
}

const clock = (at: string): string => `${at.slice(11, 16)} on ${at.slice(0, 10)}`

/** Behind what is asked for because the person typed the command. */
const tellThem = 'tell the person in one or two sentences what came of it, also where nothing did.'
const typedForIt = `The person typed \`/orchestra:estimate\` for it: once you have judged the report, ${tellThem}`

const count = (number: number, one: string, more: string): string => `${String(number)} ${number === 1 ? one : more}`

/** What the person reads behind the answer to the command they typed. */
export const lookTexts = {
  begins: 'The plan is now looked over for what would make the work better or faster.',
  running: 'An agent is already looking the plan over for what would make the work better or faster.',
  /** Where the week, or a reading that comes first, holds the reader back. Once no part is open, nobody looks any more. */
  later:
    'The plan will be looked over for what would make the work better or faster, as soon as new agents may go out, if parts of it ' +
    'are still to be begun then.',
}

const due =
  "The plan is due to be read for savings. Call plan-show, which writes the reader's order, and make the call it gives beside " +
  'the agents that go out now.'

/** What the coordinator reads. */
export const savingsTexts = {
  due,
  /** Where the person typed the command. */
  dueTyped: `${due} ${typedForIt}`,
  /** The same behind the call of the reader, since no end of a turn says it once they are out. */
  typedForIt,
  /** Where they typed it while the reader was at work. */
  running:
    'The person typed `/orchestra:estimate` while an agent is reading the plan for savings. Send nobody else, and once you ' +
    `have judged its report, ${tellThem}`,
  /** The `Agent` call follows it. */
  goesOut:
    'The plan is due to be read for savings by somebody fresh. Make the call below beside the agents that go out now, which do ' +
    'not wait for the report.',
  /** The same call follows it, for an order that stands already. */
  waits:
    'The reader of the plan for savings has not gone out yet. Make the call below beside the agents that go out now, which do ' +
    'not wait for the report.',
  /** For the coordinator at `simple`, before the first writer goes out. `checklist` is the path of `estimate`. */
  lookYourself: (checklist: string): string =>
    `Before the first agent builds, go through ${checklist} once yourself with the plan, since at this level no agent goes out ` +
    'for it, and handle each change it brings by its class.',
  /** The same below `thorough`, where the person typed the command. */
  lookTyped: (checklist: string): string =>
    `The person typed \`/orchestra:estimate\`, and at this level no agent goes out for it: go through ${checklist} once yourself ` +
    `with the plan, and handle each change it brings by its class. Then ${tellThem}`,
  /** `ids` are the entries of the ledger that hold the proposals. */
  unanswered: (ids: readonly string[]): string =>
    `${listed(ids)} ${ids.length === 1 ? 'proposes a saving' : 'propose savings'} that nobody has answered. Apply or refuse ` +
    'one whose title opens with "Act, then tell", and put every other one to the person. Close one you applied or refused with ' +
    'settle as "not a defect". Its evidence is "applied: " and what you changed, in one sentence that the person reads in the ' +
    'closing message, with no figure of what it saves, or "refused: " and the reason. The next reader is told both.',
}

/** How long a run of the project's own check took, and how many agents were at work halfway through it. */
export interface CheckRun {
  readonly seconds: number
  readonly agents: number
}

/** The order of the reader. A part, a requirement and an entry each stand on one line. */
export const savingsOrder = {
  /** The title of the order's item, which stands in no plan. */
  title: 'The plan, read for what it could save',
  openParts: 'The open parts of the plan',
  /** `plan` is the file of the plan. */
  asOf: (plan: string): string =>
    `As they stood when this order was written. \`${plan}\` holds the plan as it stands now, and counts where the two differ.`,
  part: (id: string, title: string): string => `### ${id} · ${title}`,
  writes: (paths: readonly string[]): string =>
    paths.length === 0 ? '- Writes no file' : `- Writes ${paths.map((path) => `\`${path}\``).join(', ')}`,
  waits: (id: string, shared: readonly string[]): string =>
    shared.length === 0
      ? `- Waits for ${id}, with no shared file`
      : `- Waits for ${id}, and both write ${shared.map((path) => `\`${path}\``).join(', ')}`,
  requirement: (line: string): string => `- ${line}`,
  /** What holds of a part, each `true` or a list where it does, or `null` where nothing does. */
  marks: ({ isSeen, isHigh, isAtWork, flows }: {
    readonly isSeen: boolean
    readonly isHigh: boolean
    readonly isAtWork: boolean
    readonly flows: readonly string[]
  }): string | null => {
    const marks = [
      isSeen ? ['The person sees it'] : [],
      isHigh ? ['High risk'] : [],
      flows.length === 0 ? [] : [`Flows through it: ${flows.join(', ')}`],
      isAtWork ? ['An agent is at work on it'] : [],
    ].flat()
    return marks.length === 0 ? null : `- ${marks.join(' · ')}`
  },
  merged: 'Merged already',
  done: 'Not to be built any more',
  /** Stands under it. */
  doneAs: 'Each is built and accepted, or an agent has it or had it. The forecast counts the readers still to come.',
  forecast: 'The forecast',
  /** `now` is the time as orchestra's files hold it. */
  forecastAsOf: (now: string): string => `As it stood at ${clock(now)}, when this order was written.`,
  /** `minutes` is `null` where none was measured. */
  ahead: (toCome: number, minutes: number | null): string =>
    `${count(toCome, 'agent is', 'agents are')} still to go out. ` +
    (minutes === null
      ? 'Nobody has measured yet how long one takes.'
      : `With those at work they take ${count(minutes, 'minute', 'minutes')}, where each goes out as soon as what it waits for is ` +
        'done. One round of repairs is in it. Further ones and the time between two agents are not.'),
  /** What is `null` was not measured. `usage` is the ratio to the session before. */
  job: (
    job: string,
    toCome: number,
    minutes: number | null,
    forEach: { readonly minutes: number | null; readonly before: number | null; readonly usage: number | null },
  ): string => {
    const { minutes: now, before, usage } = forEach
    const against = [
      ...(before === null ? [] : [`, against ${String(before)} in the session before`]),
      ...(usage === null ? [] : [`, and ${times(usage, 'usage')} it took ${before === null ? 'in the session before' : 'there'}`]),
    ]
    return (
      `- ${job}: ${String(toCome)} to come${minutes === null ? '' : `, ${count(minutes, 'minute', 'minutes')} each`}.` +
      (now === null
        ? ''
        : ` For each merged part it worked on ${count(now, 'minute', 'minutes')}${against.join('')}.`)
    )
  },
  /** `ids` are the requirements whose proof is `driven`. */
  driven: (ids: readonly string[]): string =>
    `${count(ids.length, 'requirement has', 'requirements have')} the proof \`driven\`, a run of the finished thing, and the forecast ` +
    `counts no agent of its own for ${ids.length === 1 ? 'it' : 'any of them'}: ${listed(ids)}. Where in the plan does each such run have its place, ` +
    'and what waits for it?',
  /** `at` is the time as orchestra's files hold it. */
  toldEnd: (at: string, isPaused: boolean): string =>
    `The end first told for this session${isPaused ? ', without the pause at the weekly stop' : ''}: about ${clock(at)}.`,
  /** `at` is as `estimate` tells it, and so is which time is a rough guess. */
  likelyEnd: (
    at: string,
    { basis, isGuessed, isPaused }: { readonly basis: Likely['basis']; readonly isGuessed: boolean; readonly isPaused: boolean },
  ): string => {
    const guess = 'a rough guess by the times of the agents so far'
    const how = { count: guess, parts: guess, last: 'with the usual repairs', work: 'a rough guess by the times of an earlier work of this project' }[basis]
    const beside = [isGuessed ? 'with the jobs nobody has measured counted like similar ones' : [], isPaused ? 'without the pause at the weekly stop' : []].flat()
    return `The likely end now, ${how}: about ${clock(at)}${beside.length === 0 ? '' : `, ${beside.join(' and ')}`}.`
  },
  /** `isHeld` is false above the stop where what is left fits. */
  week: ({ share, stop, isHeld }: { readonly share: number; readonly stop: number; readonly isHeld: boolean }): string =>
    share >= stop && !isHeld
      ? `${String(share)} % of the week is used. The stop at ${String(stop)} % is reached, and what is left of this work may still go out.`
      : `${String(share)} % of the week is used, and from ${String(stop)} % on no new agent starts.`,
  atOnce: (most: number): string => `At most ${String(most)} agents run at once.`,
  /** Two runs of one command of the project's own check that passed, with the agents at work meanwhile. */
  check: (command: string, first: CheckRun, last: CheckRun): string =>
    `The project's own check \`${command}\` took ${count(Math.round(first.seconds), 'second', 'seconds')} the first time it passed in this session, ` +
    `with ${count(first.agents, 'agent', 'agents')} at work, and ${count(Math.round(last.seconds), 'second', 'seconds')} the last time, with ${String(last.agents)} at work.`,
  /** Each question stands on one line. */
  questions: (texts: readonly string[]): string => ['What waits for the person:', ...texts.map((text) => `- ${text}`)].join('\n'),
  earlier: 'What was proposed before',
  /** A proposal with what became of it. */
  fate: (text: string, fate: string): string => `- ${text} · ${fate}`,
  /**
   * `answer` is the person's, where a ruling closed it: of its own question, or with `ruled` one that the coordinator named.
   * `not a defect` is how one is closed that was applied or refused.
   */
  closed: (how: string, evidence: string, answer: string | null): string => {
    if (how === 'answered' && answer !== null) return `the person answered: "${answer}"`
    const by = how === 'not a defect' ? evidence : `closed as ${how}: ${evidence}`
    return answer === null ? by : `${by} · what the person said there: "${answer}"`
  },
  given: (item: string): string => `taken up by ${item}`,
  asked: 'asked, and the person has not answered yet',
  unanswered: 'not answered yet',
}

/** The names of the steps, as the answer gives them where one breaks. */
export const savingsSteps = {
  readPlan: 'read the plan for its reader',
  writeOrder: "write the order of the plan's reader",
  noteTyped: 'have the plan read for savings',
}
