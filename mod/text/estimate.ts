// What Claude or the person reads of the end of a work and of what it takes of the week.
import { linesOfLargeCheck, linesOfOwnSize } from '../core/check.ts'
import { timeAt } from '../core/time.ts'
import { momentOf, onceAnew } from './week-stop.ts'

/** The shortest, the middle and the longest, in minutes. */
export interface Range {
  readonly from: number
  readonly likely: number
  readonly to: number
  /** Under how many most of them stayed. The person's own are too few to say it of. */
  readonly mostly?: number
}

/** A time as somebody says it: to five minutes, from an hour on to half an hour, and from ten hours on to an hour. */
const lasting = (minutes: number): string => {
  if (minutes < 57.5) return `${String(Math.max(5, Math.round(minutes / 5) * 5))} minutes`
  const hours = minutes < 600 ? Math.round(minutes / 30) / 2 : Math.round(minutes / 60)
  return `${String(hours)} ${hours === 1 ? 'hour' : 'hours'}`
}

/** A past moment on this computer's clock, in milliseconds, with its day where that is another one, as `yesterday at 18:00`. */
const sinceWhen = (moment: number, now: number): string => {
  const at = timeAt(moment)
  const isOn = (day: number): boolean => timeAt(day).slice(0, 10) === at.slice(0, 10)
  const time = `at ${at.slice(11, 16)}`
  if (isOn(now)) return time
  if (isOn(now - 86_400_000)) return `yesterday ${time}`
  return `on ${now - moment < 6 * 86_400_000 ? momentOf(at, ' at ') : `${at.slice(0, 10)} ${time}`}`
}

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

const fiveMinutes = 300_000
const clock = (at: number): string => timeAt(at).slice(11, 16)

const span = ({ from, to }: Range): string => {
  const [least, most] = [Math.max(1, Math.floor(from)), Math.max(1, Math.ceil(to))]
  return least === most ? `about ${String(most)} ${most === 1 ? 'minute' : 'minutes'}` : `${String(least)} to ${String(most)} minutes`
}

const under = ({ mostly }: Range): string => (mostly === undefined ? '' : `, mostly under ${String(mostly)}`)

/**
 * The three large works that were measured, in December 2026. Plain Claude Code built the first two in one conversation each,
 * and one agent checked them. The third is a whole shop that orchestra built in two stages, and several agents checked each.
 * `lines` are those added and removed, without what lay there at the start, and `points` those of a normal week on Ultra, of
 * which one holds about 6.7 million weighted tokens.
 */
const largeWorks = [
  { lines: 6391, minutes: 47, points: 3.65 / 6.7 },
  { lines: 8404, minutes: 152, points: 9.89 / 6.7 },
  { lines: 28_681, minutes: 467, points: 42.65 / 6.7 },
]
/** The changed lines of a far larger one, whose figures Claude can pass on. Nobody has built one that large. */
const farLarger = 50_000

export const grouped = (count: number): string => count.toLocaleString('en-US')
const fromTo = (figures: readonly number[], nameOf: (figure: number) => string): string =>
  `${nameOf(Math.min(...figures))} to ${nameOf(Math.max(...figures))}`
const linesOfLarge = fromTo(largeWorks.map(({ lines }) => Math.round(lines / 100) * 100), grouped)
const hoursOfFarLarger = fromTo(largeWorks.map(({ lines, minutes }) => ((farLarger / lines) * minutes) / 60), (hours) => hours.toFixed(0))

type Plan = Pick<NonNullable<(typeof plans)[string]>, 'weeks'>
const inPercent = (share: number): string => String(Number(share.toFixed(share < 10 ? 1 : 0)))
/** What each took of a week on this plan, in percent. */
const shareOfLarge = ({ weeks }: Plan): string => fromTo(largeWorks.map(({ points }) => points * weeks), inPercent)
const shareOfFarLarger = ({ weeks }: Plan): string =>
  fromTo(largeWorks.map(({ lines, points }) => (farLarger / lines) * points * weeks), (share) => share.toFixed(0))

/**
 * What it takes to have somebody read how a work is made and to correct what they name, in points as above. In December 2026
 * four readers of large projects took 16 to 26 minutes and mostly about 2 million weighted tokens each, whatever the size of the
 * change, and the one correction of theirs that was measured took 75 minutes and 2.1 million. In a project of one command both
 * together took under two minutes.
 */
const pointsOfReading = 4.1 / 6.7

/** When a check that was sent out at `sent` is done with what it brings, or `null` where that takes longer than usual. */
function whenDone(sent: number, { from, likely, to }: Range, now: number): string | null {
  const at = (minutes: number, round: (one: number) => number): number => round((sent + minutes * 60_000) / fiveMinutes) * fiveMinutes
  const [least, around, most] = [at(from, Math.floor), at(likely, Math.round), at(to, Math.ceil)]
  if (most <= now) return null
  const by = `by ${clock(most)} if it goes as usual`
  return around <= now || around === most ? by : `around ${clock(around)}, ${least <= now ? by : `between ${clock(least)} and ${clock(most)}`}`
}

/** Whose figures they are. `count` is how many of the person's own they rest on, and 0 where they are the trials'. */
const byTrials = (count: number): string => (count > 0 ? '' : ' That goes by trials, until two such works of yours have ended here.')

export const estimateTexts = {
  /** For Claude alone, behind an answer that holds no time. */
  noOwnTime: 'Tell them so, and give no time of your own.',
  noSession: 'There is no end to tell, since no session of the work is open.',
  /** For a person who typed the command where another conversation works. */
  notFromHere: 'This work belongs to another conversation; nothing was changed there.',
  /** That the person's own stop or the week holds new agents, and what lets them start. Nothing can go on past 100. */
  noEndNow: (hold: Hold): string => `There is no end to tell now: ${byHold(hold)}`,

  /** In front of the figures that `begin` gives. */
  beforeYes: 'For the question "Shall I build this?":',
  took: (count: number, whole: Range, simple: Range, thorough: Range): string =>
    `Their last ${String(count)} such works mostly took ${span(whole)}. In trials a whole new look or a workbook took up to ` +
    `${String(simple.to)} minutes, and up to ${String(thorough.to)} where two agents check: name that instead for such a work where theirs were shorter.`,
  /** In place of that where too few of their own have ended: with one agent that checks, and with two. */
  tookInTrials: (simple: Range, thorough: Range): string =>
    `In trials such works took ${span(simple)}${under(simple)}, where one agent checks, and ${span(thorough)}${under(thorough)}, where two do. ` +
    'The longest were a whole new look and a workbook, so name the upper end alone for such a work. ' +
    'Tell them only the one for the level you choose, as it stands and with no guess of your own.',
  /** Behind either, whose works were mostly small. */
  tookLarge:
    `For a far larger work name instead, as a rough guess from three works, the ${fromTo(largeWorks.map(({ minutes }) => minutes), String)} minutes that about ${linesOfLarge} changed lines took, the longest where several agents checked. ` +
    `A still larger one takes longer in proportion to its size: ${grouped(farLarger)} changed lines would take some ${hoursOfFarLarger} hours. ` +
    'Say of such a one that this is reckoned from those three works and that nobody has built one that large this way.',
  /** Behind that. `tier` is the account's plan as `readTier` gives it. */
  addsReading: (tier: string | null): string => {
    const plan = plans[tier ?? '']
    const ofWeek = plan === undefined ? '' : ` and about ${inPercent(pointsOfReading * plan.weeks)} % of a week on their plan`
    return `Above about ${grouped(linesOfLargeCheck)} changed lines, and at any size where they ask for the best code, one agent first reads how it is made and you correct what they name. In a large project that adds about an hour and a half${ofWeek}, in a work in stages for each of them, and in a small one a few minutes, as a rough guess from three works.`
  },
  /** Of the week, in place of `tookOfWeek` where too few of their own say it. */
  reckonedOfWeek: (tier: string | null): string => {
    const plan = plans[tier ?? '']
    if (plan === undefined) return 'Say nothing of their week, since nobody can tell how much their plan holds.'
    const onTheirs = plan.weeks === 1 ? '' : ` So on their plan it takes about ${shareOfLarge(plan)} %.`
    return (
      `Reckoned from three works, one of about ${linesOfLarge} changed lines takes about ${shareOfLarge({ weeks: 1 })} % of a week on Ultra, and for its size the most where several agents check.` +
      `${plan.holds}${onTheirs} A smaller one takes less and a larger one more, in proportion to its size: ` +
      `${grouped(farLarger)} changed lines would take about ${shareOfFarLarger(plan)} % of a week on their plan. ` +
      'Tell them, as a rough guess from three works, what that makes of their week for the size you expect; below 1 % say "less than 1 %".'
    )
  },
  /** Behind `tookOfWeek`, whose works were mostly small, or nothing where nobody can tell what their plan holds. */
  ofLargerWork: (tier: string | null): readonly string[] => {
    const plan = plans[tier ?? '']
    if (plan === undefined) return []
    return [
      'For a work far larger than those, tell them instead what this makes for its size, as a rough guess from three works: ' +
        `about ${linesOfLarge} changed lines take about ${shareOfLarge(plan)} % of a week on their plan, ` +
        `and ${grouped(farLarger)} would take about ${shareOfFarLarger(plan)} %.`,
    ]
  },
  /** Behind either, where the plan is known. */
  leftOfWeek: (share: number, stop: number): string =>
    `${String(share)} % of this week is used, and the work stops at ${String(stop)} %. Where it needs more than is left until then, ` +
    'say so in that question and ask beside it which part comes first.',
  /** The points of each. Claude Code gives the week in whole points, so that of one small work is mostly 0. */
  tookOfWeek: (points: readonly number[]): string => {
    const all = points.reduce((sum, one) => sum + one, 0)
    return `The last ${String(points.length)} such works took ${all === 0 ? 'less than 1 % of the week each' : `about ${String(all)} % of the week together`}.`
  },
  ofWeek: (points: number, isPart: boolean): string =>
    `Since this ${isPart ? 'part of the work' : 'work'} began, ${points === 0 ? 'less than 1' : `about ${String(points)}`} % of your week was used, with all else you used Claude for.`,

  quick: `Only words or a look change here, so it is done once it is built. Above about ${String(linesOfOwnSize)} changed lines somebody checks it first.`,
  /** While nobody was sent to check it. Building takes as long as it takes, so a moment stands for nothing there. */
  building: (start: number | null, { count, whole, rest }: { readonly count: number; readonly whole: Range; readonly rest: Range }, now: number): string => {
    const took = `${count > 0 ? `Your last ${String(count)} such works mostly` : 'Such works'} took ${span(whole)} in all${under(whole)}`
    const isLonger = start !== null && now > start + whole.to * 60_000
    return (
      `${took}${start === null ? '' : `, and this one began ${sinceWhen(start, now)}`}.${isLonger ? ' It takes longer than they did, so I name no end.' : ''}` +
      ` Once ${start === null ? 'this one' : 'it'} is built, the check and what it brings mostly take ${span(rest)} more.${byTrials(count)}`
    )
  },
  /** Once somebody was sent to check it, at `sent`. */
  ends: (sent: number, count: number, rest: Range, now: number): string => {
    const when = whenDone(sent, rest, now)
    return when === null ? 'The check and what it brings take longer than usual, so I name no end.' : `Probably done ${when}.${byTrials(count)}`
  },
  /** The same where what is checked may be a part of a larger work, or `null` where the check takes longer than usual. */
  endsSoFar: (sent: number, count: number, rest: Range, now: number): string | null => {
    const when = whenDone(sent, rest, now)
    return when === null
      ? null
      : `The check of what stands so far, with what it brings, is probably done ${when}.${byTrials(count)} I cannot tell whether more is built after it.`
  },
  /**
   * Of a large work, and of one of which a part was checked and more is being built. No record says how much is still to
   * come, which Claude knows, so what is measured stands here and one of `namesEnd` behind it. `isPart` is whether a
   * session of the work has ended before, whose time and lines are not in it.
   */
  soFar: (start: number, lines: number, now: number, isPart: boolean): string =>
    `${isPart ? 'This part of the work' : 'The work'} began ${sinceWhen(start, now)}, ${lasting((now - start) / 60_000)} ago, and ${grouped(lines)} changed lines, not counting lock files, are committed so far. ` +
    'The time since includes every pause, as while the computer slept, a question waited, the work was stopped or the week was used up.',
  /** Who names the end then, by who reads it: Claude, a person whose command Claude goes on from, or one who has to ask, here or elsewhere. */
  namesEnd: {
    claude:
      'Where they ask how long it takes, name first one rough time when it will be done, with an earliest and a latest, as a guess; in a work in stages that of this stage, and say so. ' +
      'Then say in half a sentence what it rests on. Reckon it from what is still open of what was agreed for it and from the pace so far without such pauses, with the check and what it brings behind it.',
    claudeNext: 'Claude now names a rough time for the end.',
    askHere: 'For a rough time, ask Claude how long it still takes.',
    askThere: 'For a rough time, ask Claude in the conversation the work belongs to how long it still takes.',
  },
  /** For Claude behind `building`, since no record says of a work with few lines so far that it is to be a large one. */
  toldBefore: 'Where you told them a longer time for what is being built now, name one rough end by that instead, as a guess, counted from its start and with each pause since then added; where that has passed, say so and name a new one from what is still open.',

  /** What the person reads behind the answer to the command they typed, and what Claude is told then. */
  looks: 'Claude now says what is still to do, and looks once for what would make the work better or faster.',
  look: [
    'The person typed `/orchestra:estimate` and has read its answer. Write in their language. ' +
      'Where that answer left the end to you, or you told them a longer time for what is being built now, call `estimate` and name the end first, as it says. ' +
      'Then tell them, in one line each, what is still to do, and look once, for real:',
    '- What are you about to make that no word of theirs asks for?',
    '- What could they see or decide now, so that nothing is built twice?',
    '- What runs twice, or one after the other without need?',
    '- Where does the result rest on one kind of evidence, and what would a second one cost?',
    'Do at once what changes only the way of working, and ask about what changes the result or the price. Never save on the check. Say what came of it, also where nothing did.',
  ].join('\n'),
}

/** The names of the steps, as the stored report of a fault gives them. */
export const estimateSteps = {
  noteWeek: "write the week's share into the log",
  look: 'look for what would make the work better or faster',
}
