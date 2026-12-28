// What the coordinator or the person reads of a forecast.
import type { Job } from '../core/jobs.ts'
import { isNear, type Likely, type Move, type Parts, type PauseStand, type Reach, type SaidEnd, type WeekNeed } from '../core/likely.ts'
import { timeAt } from '../core/time.ts'
import type { Range } from './estimate-simple.ts'
import { listed } from './stop.ts'
import { momentOf, onceAnew } from './week-stop.ts'

/** What the agents on each job do, as several of them do it. One of them takes an s behind the first word. */
const does: Readonly<Record<Job, string>> = {
  build: 'build',
  fix: 'repair',
  research: 'look things up',
  exercise: 'use the result',
  proof: 'run the proofs',
  measure: 'measure',
  'review-proof': 'check the proofs',
  'check-finding': 'check a finding',
  'review-code': 'read the code',
  'review-words': 'read the texts',
  'review-intent': 'compare the result with the request',
  'read-plan': 'read the plan',
  check: 'check the work',
}
/** A job this release does not know, as a record may name one, stands as it is. */
const isKnown = (job: string): job is Job => Object.hasOwn(does, job)
export const doing = (job: string, count: number): string => {
  const words = isKnown(job) ? does[job] : `have the job ${job}`
  return count === 1 ? words.replace(/^have/, 'has').replace(/^(?!has)\w+/, '$&s') : words
}

const agents = (count: number): string => (count === 1 ? '1 agent' : `${String(count)} agents`)

/** The agents on these jobs, as `1 agent that reads the texts and 2 agents that build`. */
const agentsOn = (jobs: readonly string[]): string =>
  listed(
    [...new Set(jobs)].map((job) => {
      const count = jobs.filter((one) => one === job).length
      return `${agents(count)} that ${doing(job, count)}`
    }),
  )

const figure = (points: number, decimals: number): string => String(Number(points.toFixed(decimals)))

/** How the week's share of so many agents is named. `points` are those measured for each. */
const share = (count: number, points: number): string => `about ${figure(count * points, 1)} % of the week`

/** A figure of the week that nobody measured to a tenth, once it is large. */
const percent = (points: number): string => figure(points, points < 10 ? 1 : 0)

/** A time as somebody says it: to five minutes, from an hour on to half an hour, and from ten hours on to an hour. */
const amountOf = (minutes: number): readonly [string, string] => {
  if (minutes < 57.5) return [String(Math.max(5, Math.round(minutes / 5) * 5)), 'minutes']
  const hours = minutes < 600 ? Math.round(minutes / 30) / 2 : Math.round(minutes / 60)
  return [String(hours), hours === 1 ? 'hour' : 'hours']
}
export const span = (minutes: number): string => amountOf(minutes).join(' ')
/** The range behind a likely time, as `; it can take between 7 and 20 hours`, or nothing where both are told alike. */
const orBetween = (from: number, to: number): string => {
  const [least, unit] = amountOf(from)
  const [most, other] = amountOf(to)
  if (span(from) === span(to)) return ''
  return `; it can take between ${least}${unit === 'minutes' && other !== 'minutes' ? ' minutes' : ''} and ${most} ${other}`
}
/** A likely share with the range behind it, `more` following the first figure. */
const shareWithin = (from: number, likely: number, to: number, more = ''): string =>
  `about ${percent(likely)} %${more}${percent(from) === percent(to) ? '' : `, perhaps ${percent(from)} to ${percent(to)} %`}`

/** A moment on this computer's clock with its day, as `today around 18:00`. `now` is in milliseconds. */
const dayOf = (at: string, now: number): string => {
  const day = at.slice(0, 10)
  const near = ['yesterday', 'today', 'tomorrow'].find((_name, index) => timeAt(now + (index - 1) * 86_400_000).slice(0, 10) === day)
  const time = ` around ${at.slice(11, 16)}`
  if (near !== undefined) return `${near}${time}`
  return `on ${Math.abs(Date.parse(at) - now) < 6 * 86_400_000 ? momentOf(at, ' around ') : `${day}${time}`}`
}

/** The same, where the day is named only if it is another one, as `around 18:00`. */
export const sameDay = (at: string, now: number): string => dayOf(at, now).replace(/^today /, '')

/** An end likely in so many minutes as every place names it. It goes by the moment that is told, so one end has one form. */
const whenOf = (minutes: number, end: string, now: number): string => {
  if (minutes < 1) return 'any moment now'
  return isNear(end, now) ? 'in about 5 minutes' : dayOf(end, now)
}

/** That it is done so many minutes from now, without a full stop. `end` is that moment as it is told. */
const doneIn = (isRough: boolean, minutes: number, end: string, now: number, { isAhead: isPaused, move }: PauseStand): string => {
  const opening =
    isRough
      ? `As a rough guess${isPaused ? ' and without the pause at your weekly stop' : ''}, this is done`
      : `${isPaused ? 'Without the pause at your weekly stop this would' : 'This will'} probably be done`
  if (minutes < 1) return `${opening} ${whenOf(minutes, end, now)}; it has already taken longer than usual`
  return `${opening}${move === 'goes' ? ' before your week runs full after all:' : ''} ${whenOf(minutes, end, now)}`
}

/** The pause at the weekly stop, with the moment the week begins anew. */
export type Pause = PauseStand & { readonly resetsAt: string | null }
/**
 * What the pause makes of the end, behind `opening`, or nothing where none lies ahead. Where the week begins anew before
 * that end, its moment would read as an earlier one.
 */
const withPause = ({ isAhead, resetsAt }: Pause, end: string, opening: string): string => {
  if (!isAhead) return ''
  const isBehind = resetsAt !== null && Date.parse(resetsAt) > Date.parse(end)
  return `${opening}${isBehind ? `not before ${momentOf(resetsAt, ' at ')}` : 'later'}.`
}

/** What stands in no figure. */
const notIn = 'Not counted: time spent waiting for your answers, with the computer off or with the week used up.'

/** The parts that wait for the person themselves, as `1 part waits for your answer`. */
const waitsForYou = (count: number): string => `${count === 1 ? '1 part waits' : `${String(count)} parts wait`} for your answer`

/** After what a first time comes. Where parts are done, nobody has read one. */
const firstTime = ({ all, open }: Parts): string => `A time can come once the first part ${open < all ? 'has been read' : 'is done'}.`
/** After what a likely time takes the place of the least. */
const likelyTime = ({ all }: Parts): string => {
  const quarter = Math.ceil(all / 4)
  return `A likely time comes once ${quarter === 1 ? '1 part is' : `${String(quarter)} parts are`} done.`
}

const partsDone = ({ all, open }: Parts): string =>
  `${String(all - open)} of ${all === 1 ? '1 part' : `${String(all)} parts`} ${all - open === 1 ? 'is' : 'are'} done`

/** What the agents still to come take of the week, or nothing where none comes or their share was never measured. */
const shareOf = ({ from, likely, to }: Reach, points: number | null): string => {
  if (points === null || (likely ?? from) === 0) return ''
  if (likely === null || to === null) return ` The rest will use at least ${percent(from * points)} % of your week.`
  return ` The rest will use ${shareWithin(from * points, likely * points, to * points, ' of your week')}.`
}

/** An entry of the field `agents`: how many agents the coordinator expects in a session. */
export interface Expected {
  readonly session: string
  readonly count: number
}

/**
 * What an account pays in: the points of the week measured for each agent, by this work unless `isOfOtherWork` says that
 * an earlier one of the project did, or the model each one runs on. `tier` is the account's plan as `readTier` gives it,
 * where nothing was measured.
 */
export type Paid =
  | { readonly kind: 'share'; readonly points: number | null; readonly isOfOtherWork?: boolean; readonly tier?: string | null }
  | { readonly kind: 'use'; readonly model: string }

/**
 * The points of a normal week on Ultra for each agent that was sent out for more than a repair, all else in it, by two large
 * works of orchestra's own of December 2026: 35.8 million weighted tokens over 34 agents, and 413.7 million over 355. A
 * million is four units of the cost Claude Code states for a run, and by twelve measured intervals one unit is 0.038 points.
 */
const trials = { from: 0.16, to: 0.18 } as const

/**
 * The plans of which Anthropic states what a week holds, by Claude Code's names for them, and how many of their weeks one on
 * Ultra holds. Its pages said on 27 December 2026 of Ultra, once Max 20x, "Get 10 times the Pro plan's usage every week."
 * and "The Max 20x plan is now called the Ultra plan.", and of Max "The Max plan includes five times the Pro plan's usage
 * every five hours and every week.":
 * https://support.claude.com/en/articles/17728952-what-is-the-ultra-plan
 * https://support.claude.com/en/articles/11049741-what-is-the-max-plan
 * Any other name, as an organisation's plan has, says nothing of its week.
 */
export const plans: Readonly<Record<string, { readonly weeks: number; readonly holds: string }>> = {
  max_20x: { weeks: 1, holds: '' },
  max_5x: { weeks: 2, holds: " By Anthropic's own figures a week on Max holds half as much as one on Ultra." },
  pro: { weeks: 10, holds: " By Anthropic's own figures a week on Pro holds a tenth as much as one on Ultra." },
}

/** What `trials` say of so many agents on this plan, and where that comes from, or `null` where they say nothing of it. */
const byTrials = (count: number, tier: string | null): { readonly source: string; readonly from: number; readonly to: number } | null => {
  const plan = plans[tier ?? '']
  if (plan === undefined) return null
  const source =
    'How much of a week an agent takes has not been measured in this project yet. In two large works of orchestra\'s own it was ' +
    `${String(trials.from)} to ${String(trials.to)} % on Ultra, repairs included.${plan.holds}`
  return { source, from: count * plan.weeks * trials.from, to: count * plan.weeks * trials.to }
}

/** A range of the week, which above 100 % says what that means. */
const ofYourWeek = (least: number, most: number): string => {
  const [from, to] = [percent(least), percent(most)]
  const range = `about ${from === to ? from : `${from} to ${to}`} %`
  if (Number(from) > 100) return `more than one whole week, ${range} of yours`
  return `${range} of your week${Number(to) > 100 ? ', so perhaps more than one whole week' : ''}`
}

const noEnd = 'There is no measured figure yet of when the work ends'

/** Behind the last share of the week an answer names: it comes from two readings of the account, whoever used it. */
const measuredOn = (subject: string): string =>
  `${subject} is measured on the whole account: where Claude was used for anything else meanwhile, that is in it, and the agents alone take less.`
const ofAccount = measuredOn('This')
/** The same where sentences on the time stand between. */
export const shareOfAccount = measuredOn('The share of the week')

/**
 * What holds new agents back: the person's own stop, the week at its stop, or the week that has begun anew and waits for a
 * message of theirs. Of a work in another conversation nobody here knows whether it goes on above the stop.
 */
export type Hold =
  | { readonly kind: 'stopped' | 'anew' | 'elsewhere' }
  | {
      readonly kind: 'week'
      readonly resetsAt: string | null
      /** Whether the work goes on by itself then. */
      readonly goesOn: boolean
    }

const byHold = (hold: Hold): string => {
  if (hold.kind === 'week') {
    const goesOn = hold.goesOn ? 'the work goes on by itself, if this computer is on and this conversation open' : 'a written message lets the work go on'
    return (
      `the weekly stop holds new agents back. ${onceAnew(hold.resetsAt)}, ${goesOn}. ` +
      'Before that, "run to the limit" lets it go on, as long as less than 100 % of the week is used.'
    )
  }
  return {
    stopped: 'the work was stopped, and no new agent starts until it is taken up again, by typing `/orchestra:start` or by saying so.',
    anew: 'the week has begun anew, and what is left waits for you: write Claude a message and it goes on.',
    elsewhere: 'whether the week lets the work go on shows in the conversation it belongs to.',
  }[hold.kind]
}

export const estimateTexts = {
  unknownSession: (names: readonly string[], known: readonly string[]): string =>
    `The plan holds no session named ${names.map((name) => JSON.stringify(name)).join(', ')}. ` +
    (known.length === 0
      ? 'It holds none yet: enter each one with "plan" first.'
      : `Its sessions: ${known.join(', ')}.`),

  /** For the coordinator alone, behind an answer that holds no time. */
  noOwnTime: 'Tell them so, and give no time of your own.',
  noItem: `${noEnd}, since the plan has no item for this session.`,
  noSession: `${noEnd}, since no session of the work is open.`,
  /** `jobs` are those of the agents nobody has a time for. `isGone` says that a time told before stands in front. */
  notMeasured: (jobs: readonly string[], isGone = false): string => {
    const why = `${agentsOn(jobs)} still ${jobs.length === 1 ? 'has' : 'have'} to finish, and nobody has measured how long that takes.`
    return isGone ? `${why} So I cannot give a new one yet. That alone holds nothing up.` : `${noEnd}: ${why}`
  },
  /**
   * Where neither a session nor a work before left its figures and this one has none yet. Where parts are done, nobody has
   * read one. `canBringRepairs` is whether one is to be expected, `isGone` is as `notMeasured` takes it, and `standIn` is
   * what `standIn` says, `null` where no trial is like this work. Of one part without it no time comes before it is done.
   */
  firstFigure: (parts: Parts, canBringRepairs: boolean, isGone = false, standIn: string | null = null): string =>
    `${standIn ?? (isGone ? 'I cannot give a new one yet.' : 'There is no measured figure yet of when this is done.')} ` +
    `The plan calls for ${agents(parts.planned)} on ${parts.all === 1 ? '1 part' : `${String(parts.all)} parts`} so far${canBringRepairs ? ', and repairs usually add more' : ''}.` +
    (standIn !== null ? ' A time measured in this work comes once the part has been read.' : parts.all === 1 ? '' : ` ${firstTime(parts)}`),
  /**
   * What the trials say of a work with a plan of one part. `start` is when it began, or `null` where it lay idle since or
   * is held, so that the minutes gone by say nothing.
   */
  standIn: ({ from, to }: Pick<Range, 'from' | 'to'>, start: number | null, now: number): string => {
    const span = `${String(from)} to ${String(to)} minutes in all`
    return start !== null && now > start + to * 60_000
      ? `Only three trials of orchestra with a plan of one part, a thin basis, say how long this takes: ${span}. This work has already taken longer, so I name no end.`
      : `As a thin guess, resting on only three trials of orchestra with a plan of one part, this takes ${span}; yours can take longer.${start === null ? '' : ` It began at ${timeAt(start).slice(11, 16)}.`}`
  },
  /**
   * When it is done, the likely time first and its range behind it. `points` are those of the week measured for each
   * agent, and `null` leaves the share out. `end` is the moment it is told as. `isGuessed` is whether it counts an agent by
   * the time of similar ones. `isPauseNamed` says whether the end with the pause is to be named, which what is said of the
   * week does itself.
   */
  ends: (
    { basis, minutes, agents: count }: Likely,
    { parts, points, now, end, pause, isGuessed, isPauseNamed = true }: {
      readonly parts: Parts
      readonly points: number | null
      readonly now: number
      readonly end: string | null
      readonly pause: Pause
      readonly isGuessed: boolean
      readonly isPauseNamed?: boolean
    },
  ): string => {
    const share = shareOf(count, points)
    const { from, likely, to } = minutes
    if (likely === null || to === null || end === null) {
      return `${partsDone(parts)}. The rest takes at least ${span(from)}, and often two to four times that.${share} ${likelyTime(parts)}`
    }
    const range = likely < 1 ? '' : `${isNear(end, now) ? '' : `, in about ${span(likely)}`}${orBetween(from, to)}`
    const soFar = 'the measured times of the agents so far'
    const source = { count: soFar, parts: soFar, last: 'how an earlier session went', work: 'how an earlier work of this project went' }[basis]
    return `${doneIn(basis !== 'last' || isGuessed, likely, end, now, pause)}${range}.${isPauseNamed ? withPause(pause, end, ' With it, ') : ''}${share} Based on ${source}. ${notIn}${parts.waiting === 0 ? '' : ` ${waitsForYou(parts.waiting)} now.`}`
  },
  /** The first sentence of `ends` alone, for `status`, with what can hold that end up. */
  end: (
    basis: Likely['basis'],
    { minutes, end, now, pause, isGuessed, waiting }: {
      readonly minutes: number
      readonly end: string
      readonly now: number
      readonly pause: Pause
      readonly isGuessed: boolean
      readonly waiting: number
    },
  ): string => {
    const later = waiting === 0 ? '' : `, or later, since ${waitsForYou(waiting)}`
    return `${doneIn(basis !== 'last' || isGuessed, minutes, end, now, pause)}${later}${withPause(pause, end, '; with it, ') || '.'}`
  },
  /** `waitsFor` is what a time waits for: the first figures, or as many parts as a likely one takes, or `null` for a job nobody measured. */
  noEndYet: (parts: Parts, waitsFor: 'first' | 'likely' | null): string => {
    const opening = 'When this is done is not known yet'
    if (waitsFor === null) return `${opening}.`
    if (waitsFor === 'likely') return `${opening}. ${likelyTime(parts)}`
    // Nobody reads this one part behind its builder, or it is a review of one, so its time comes with its end.
    return parts.all === 1 ? `${opening}: with one part, no time comes before it is done.` : `${opening}. ${firstTime(parts)}`
  },
  /** In front of `ends`, how it differs from the end last told, or nothing where it does not. */
  moved: (move: Move, { end }: SaidEnd, now: number, hasGrown: boolean): string => {
    if (move === 'same' || move === 'first') return ''
    const before = sameDay(end, now)
    const why = hasGrown ? ', since the plan has grown' : ''
    if (move === 'gone') return `The time I said (${before}) no longer holds${why}: `
    return move === 'later' ? `Later than I said (${before})${why}: ` : `Earlier than I said (${before}): `
  },
  /** That the work will not fit into the week. `points` are those of the week measured for each agent. */
  weekFull: (
    {
      need: { share, stop },
      points,
      resetsAt,
      goesOn,
    }: { readonly need: WeekNeed; readonly points: number; readonly resetsAt: string | null; readonly goesOn: boolean },
    { from, likely, to }: Reach,
  ): string => {
    const need =
      likely === null || to === null
        ? `at least ${percent(from * points)} % more`
        : shareWithin(from * points, likely * points, to * points, ' more')
    const anew = resetsAt === null ? 'the moment the week begins anew' : momentOf(resetsAt, ' at ')
    const pause = goesOn ? ` and goes on by itself from ${anew}, if this computer is on and this conversation open.` : `. From ${anew} it can go on once you write.`
    return (
      `This will probably not fit into your week: ${percent(share)} % is used, and the rest needs ${need}. ` +
      `At ${String(stop)} % the work pauses${pause} What is finished by then stays.`
    )
  },
  /** For the coordinator, behind `weekFull` as it is told the first time. A part that can begin holds a dialog back once. */
  askFirst:
    'Judge the reports that are in, send no new part out yet, and ask the person which part they want first, unless the request or an earlier answer says so or lets the work run to the limit. ' +
    'Where the dialog is held back for a part that can begin, make the same call again at once. ' +
    'Then order the parts still to begin so that what is finished before the pause can be used by itself, and go on. ' +
    'While they are away, take the order you recommend and tell them.',
  /** Behind it in the answer that holds an order. */
  holdOrder:
    'What is ordered above waits for that too: make the call once it is settled what comes first, and where another part does, take its order back with `discard`.',
  /** At an agent's end, with what `estimate` would say to the person. */
  nameEnd: (said: string): string => `Name this end to the person in your reply: "${said}"`,
  /** At an agent's end that moves nothing, for the coordinator alone: the end its replies go on naming, and that there is none. */
  stands: (minutes: number, end: string, now: number, pause: PauseStand): string =>
    `The end last told stands: ${estimateTexts.lastTold(minutes, end, now, pause)}.`,
  /** That end alone, as `around 18:00`. */
  lastTold: (minutes: number, end: string, now: number, { isAhead }: PauseStand): string =>
    `${whenOf(minutes, end, now).replace(/^today /, '')}${isAhead ? ', without the pause at the weekly stop' : ''}`,
  nameNone: 'Name no end: the week holds new agents back.',
  /** For a person who typed the command where another conversation works. */
  notFromHere: 'This work belongs to another conversation; nothing was changed there.',
  /** Behind the end, which of the agents it counts by the time of similar ones, since nobody has measured their job. */
  guessed: (jobs: readonly string[]): readonly string[] =>
    jobs.length === 0 ? [] : [`Not measured yet and counted like similar agents, so only roughly: ${agentsOn(jobs)}.`],
  /** That the person's own stop or the week holds new agents, and what lets them start. Nothing can go on past 100. */
  noEndNow: (hold: Hold): string => `There is no end to tell now: ${byHold(hold)}`,
  /**
   * In place of `ends`, where the person's own stop or the week holds new agents. `minutes` is `null` where the level calls
   * for none and one waits all the same, as for a repair.
   */
  held: (minutes: Reach | null, hold: Hold): string => {
    const opening = `${estimateTexts.noEndNow(hold)} `
    if (minutes === null) return `${opening}A repair or another start waits, and no figure holds its time.`
    const { from, likely, to } = minutes
    return likely === null || to === null
      ? `${opening}Once it goes on, what is left takes at least ${span(from)}, and usually more.`
      : `${opening}Once it goes on, what is left probably takes about ${span(likely)}${orBetween(from, to)}.`
  },
  /** Behind the answer to the typed command, in the place of who looks the plan over. */
  nobodyLooks: 'Nothing is left to build, so nobody looks it over.',
  nothingLeft: 'No further agent is planned; repairs, if any, and the ending are left.',
  lastOnes: 'No further agent is planned after those at work now; repairs can still follow.',
  /** In its place where nobody is at work either. */
  repairLeft: 'No further agent is planned, but what was found is still to be mended and looked at again.',
  /** `guessed` are the jobs of the agents, one at work among them, that go by the time of similar ones. */
  toCome: (jobs: readonly Job[], paid: Paid, guessed: readonly string[] = []): string => {
    const model = paid.kind === 'use' ? `, on ${paid.model}` : ''
    const each = [...new Set(jobs)].map((job) => {
      const count = jobs.filter((one) => one === job).length
      return `${String(count)} that ${doing(job, count)}${model}`
    })
    const said =
      [`Still to come: ${agents(jobs.length)} (${each.join(model === '' ? ', ' : '; ')}).`, ...estimateTexts.guessed(guessed)].join(' ')
    if (paid.kind === 'use' || paid.points === null) return said
    const points = `about ${figure(paid.points, 2)} % of the week`
    const taken = paid.isOfOtherWork === true ? `took ${points} in an earlier work of this project` : `has taken ${points} so far`
    return `${said} Each agent ${taken}, as measured. ${ofAccount}`
  },
  /** Where agents are to come and neither this work nor an earlier one of the project measured what one takes of the week. */
  weekUnmeasured: (count: number, { tier = null }: Extract<Paid, { kind: 'share' }>): string => {
    const said = byTrials(count, tier)
    if (said === null) return 'Nobody can say yet whether your week holds this work, since how much of a week an agent takes has not been measured yet.'
    return `${said.source} By that, the ${agents(count)} still to come would take ${ofYourWeek(said.from, said.to)}; it can be more.`
  },
  /** For the same, whatever the account pays in: whoever leaves without `/orchestra:away` reads it nowhere else. */
  staysOn: 'Say in the playback of a work that goes by a plan that it goes on only while this window is open and the computer awake.',
  /** For the coordinator before the yes to a work that goes by a plan, of which no agent is counted yet. */
  beforePlan: (points: number | null, tier: string | null): string => {
    const opening = 'For the playback of a work that goes by a plan:'
    const order =
      'Name in it, as a rough guess, what the agents you expect would take of their week by that, and that it can be more. ' +
      'Where that is above 100 %, say that it is more than one whole week.'
    if (points !== null) {
      return `${opening} In an earlier work of this project each agent took about ${figure(points, 2)} % of the week, with all else they used Claude for. ${order}`
    }
    const said = byTrials(1, tier)
    if (said === null) return `${opening} Say of the week only that nobody can tell yet whether it holds the work, since nobody has measured what an agent takes of it.`
    const onTheirs = said.from === trials.from ? '' : ` So on their plan an agent takes about ${figure(said.from, 2)} to ${figure(said.to, 2)} %.`
    return `${opening} ${said.source}${onTheirs} ${order}`
  },
  expected: (sessions: readonly Expected[], paid: Paid): string =>
    [
      ...sessions.map(({ session, count }) => {
        const said = `- ${session}: ${agents(count)}`
        if (paid.kind === 'use') return `${said} on ${paid.model}`
        return paid.points === null ? said : `${said}, ${share(count, paid.points)}`
      }),
      ...(paid.kind === 'use'
        ? []
        : [paid.points === null ? estimateTexts.weekUnmeasured(sessions.reduce((sum, { count }) => sum + count, 0), paid) : ofAccount]),
    ].join('\n'),
}

/** The names of the steps, as the stored report of a fault gives them. */
export const estimateSteps = {
  noteWeek: "write the week's share into the log",
  nameEnd: 'say when the work will probably be done',
}
