// What is said of the end and the week of a work without a plan, which has no parts to reckon with.
import { timeAt } from '../core/time.ts'
import { plans } from './estimate.ts'

/** The shortest, the middle and the longest, in minutes. */
export interface Range {
  readonly from: number
  readonly likely: number
  readonly to: number
  /** Under how many most of them stayed. The person's own are too few to say it of. */
  readonly mostly?: number
}

const fiveMinutes = 300_000
const clock = (at: number): string => timeAt(at).slice(11, 16)

const span = ({ from, to }: Range): string => {
  const [least, most] = [Math.max(1, Math.floor(from)), Math.max(1, Math.ceil(to))]
  return least === most ? `about ${String(most)} ${most === 1 ? 'minute' : 'minutes'}` : `${String(least)} to ${String(most)} minutes`
}

const under = ({ mostly }: Range): string => (mostly === undefined ? '' : `, mostly under ${String(mostly)}`)

/**
 * The two large works that were measured, in December 2026. Plain Claude Code built each in one conversation, and one agent
 * checked it. `lines` are those added and removed, without what lay there at the start, and `points` those of a normal week
 * on Ultra, of which one holds about 6.7 million weighted tokens.
 */
const largeWorks = [
  { lines: 6391, minutes: 47, points: 3.65 / 6.7 },
  { lines: 8404, minutes: 152, points: 9.89 / 6.7 },
]
/** The changed lines of a far larger one, whose figures Claude can pass on. Nobody has built one that large. */
const farLarger = 50_000

const grouped = (count: number): string => count.toLocaleString('en-US')
const fromTo = (figures: readonly number[], nameOf: (figure: number) => string): string =>
  `${nameOf(Math.min(...figures))} to ${nameOf(Math.max(...figures))}`
const linesOfLarge = fromTo(largeWorks.map(({ lines }) => Math.round(lines / 100) * 100), grouped)
const hoursOfFarLarger = fromTo(largeWorks.map(({ lines, minutes }) => ((farLarger / lines) * minutes) / 60), (hours) => hours.toFixed(0))

interface Plan {
  /** How many of its weeks one on Ultra holds. */
  readonly weeks: number
}
/** What each took of a week on this plan, in percent. */
const shareOfLarge = ({ weeks }: Plan): string =>
  fromTo(largeWorks.map(({ points }) => points * weeks), (share) => String(Number(share.toFixed(share < 10 ? 1 : 0))))
const shareOfFarLarger = ({ weeks }: Plan): string =>
  fromTo(largeWorks.map(({ lines, points }) => (farLarger / lines) * points * weeks), (share) => share.toFixed(0))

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

export const simpleEndTexts = {
  /** In front of the figures that `begin` gives. */
  beforeYes: 'For the question whether to build it, where it goes the simple way:',
  took: (count: number, whole: Range): string => `Their last ${String(count)} such works mostly took ${span(whole)}.`,
  /** In place of that where too few of their own have ended: with one agent that checks, and with two. */
  tookInTrials: (simple: Range, thorough: Range): string =>
    `In trials such works took ${span(simple)}${under(simple)}, where one agent checks, and ${span(thorough)}${under(thorough)}, where two do. ` +
    'Tell them only the one for the level you choose, as it stands and with no guess of your own.',
  /** Behind either, whose works were mostly small. */
  tookLarge:
    `For a far larger work name instead, as a rough guess from two works, the ${fromTo(largeWorks.map(({ minutes }) => minutes), String)} minutes that plain Claude Code with one agent that checked took for about ${linesOfLarge} changed lines. ` +
    `A still larger one takes longer in proportion to its size: ${grouped(farLarger)} changed lines would take some ${hoursOfFarLarger} hours. ` +
    'Say of such a one that this is reckoned from those two works and that nobody has built one that large this way.',
  /** Of the week, in place of `tookOfWeek` where too few of their own say it. `tier` is the account's plan as `readTier` gives it. */
  reckonedOfWeek: (tier: string | null): string => {
    const plan = plans[tier ?? '']
    if (plan === undefined) return 'Say nothing of their week, since nobody can tell how much their plan holds.'
    const onTheirs = plan.weeks === 1 ? '' : ` So on their plan it takes about ${shareOfLarge(plan)} %.`
    return (
      `Reckoned from two works, one of about ${linesOfLarge} changed lines with one agent that checks takes about ${shareOfLarge({ weeks: 1 })} % of a week on Ultra.` +
      `${plan.holds}${onTheirs} A smaller one takes less and a larger one more, in proportion to its size: ` +
      `${grouped(farLarger)} changed lines would take about ${shareOfFarLarger(plan)} % of a week on their plan. ` +
      'Tell them, as a rough guess from two works, what that makes of their week for the size you expect; below 1 % say "less than 1 %".'
    )
  },
  /** Behind `tookOfWeek`, whose works were mostly small, or nothing where nobody can tell what their plan holds. */
  ofLargerWork: (tier: string | null): readonly string[] => {
    const plan = plans[tier ?? '']
    if (plan === undefined) return []
    return [
      'For a work far larger than those, tell them instead what this makes for its size, as a rough guess from two works: ' +
        `about ${linesOfLarge} changed lines with one agent that checks take about ${shareOfLarge(plan)} % of a week on their plan, ` +
        `and ${grouped(farLarger)} would take about ${shareOfFarLarger(plan)} %.`,
    ]
  },
  /** The points of each. Claude Code gives the week in whole points, so that of one small work is mostly 0. */
  tookOfWeek: (points: readonly number[]): string => {
    const all = points.reduce((sum, one) => sum + one, 0)
    return `The last ${String(points.length)} took ${all === 0 ? 'less than 1 % of the week each' : `about ${String(all)} % of the week together`}.`
  },
  ofWeek: (points: number): string =>
    `Since this work began, ${points === 0 ? 'less than 1' : `about ${String(points)}`} % of your week was used, with all else you used Claude for.`,

  quick: 'Only words or a look change here and nobody checks it, so it is done once it is built.',
  /** While nobody was sent to check it. Building takes as long as it takes, so a moment stands for nothing there. */
  building: (start: number | null, { count, whole, rest }: { readonly count: number; readonly whole: Range; readonly rest: Range }, now: number): string => {
    const took = `${count > 0 ? `Your last ${String(count)} such works mostly` : 'Such works'} took ${span(whole)} in all${under(whole)}`
    const isLonger = start !== null && now > start + whole.to * 60_000
    return (
      `${took}${start === null ? '' : `, and this one began at ${clock(start)}`}.${isLonger ? ' It takes longer than they did, so I name no end.' : ''}` +
      ` Once it is built, the check and what it brings mostly take ${span(rest)} more.${byTrials(count)}`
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
   * come, which Claude knows, so what is measured stands here and one of `namesEnd` behind it.
   */
  soFar: (start: number, lines: number, now: number): string =>
    `It began at ${clock(start)}, ${grouped(Math.round((now - start) / 60_000))} minutes ago, and ${grouped(lines)} changed lines are committed so far. ` +
    'The minutes also hold any time in which the computer slept or a question waited.',
  /** Who names the end then, by who reads it: Claude, a person whose command Claude goes on from, or one who has to ask. */
  namesEnd: {
    claude:
      'Tell the person that, and name one rough time when it will be done, with an earliest and a latest. Reckon it from what is still open of what was agreed and from the pace so far, ' +
      'with the check and what it brings behind it, and say that it is a guess.',
    claudeNext: 'Claude now names a rough time when it will be done.',
    onceAsked: 'For a rough time when it will be done, ask Claude how long it still takes.',
  },
  /** For Claude behind `building` while nothing is committed, since no record says yet that the work is to be a large one. */
  toldBefore: 'Where you told them a longer time before their yes, name that one instead, as a guess.',

  /** What the person reads behind the answer to the command they typed, and what Claude is told then. */
  looks: 'Claude now says what is still to do, and looks once for what would make the work better or faster.',
  look: [
    'The person typed `/orchestra:estimate` and has read when the work will be done and what it takes of the week. Tell them in their language, in one line each, what is still to do. ' +
      'Where the answer left the end to you, or you told them a longer time before their yes and nothing is committed yet, call `estimate` and name the end as it says. Then look once, for real:',
    '- What are you about to make that no word of theirs asks for?',
    '- What could they see or decide now, so that nothing is built twice?',
    '- What runs twice, or one after the other without need?',
    '- Where does the result rest on one kind of evidence, and what would a second one cost?',
    'Do at once what changes only the way of working, and ask about what changes the result or the price. Never save on the check. Say what came of it, also where nothing did.',
  ].join('\n'),
}
