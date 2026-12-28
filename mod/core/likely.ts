// What a session will really take: what `forecastOf` counts, corrected by what the last session took beyond its own count.
import { askedOf, type AskedPoint, takenBack } from './due.ts'
import type { CalledFor, Forecast, Stand } from './forecast.ts'
import { longestRound, toCome } from './forecast.ts'
import { typeOf, type Job } from './jobs.ts'
import { isPlanShows } from './plan-reading.ts'
import { isStage } from './readers.ts'
import { hasShownDrafts } from './ready.ts'
import { type Helper, isOfKind, type LogFields, type LogLine, type Plan, type PlannedItem, type Ruling, type Session } from './records.ts'
import { timeAt } from './time.ts'
import { isUnderWay } from '../io/agents.ts'

/**
 * How often an earlier session took what it had first counted, in minutes and in agents. Both are `null` where it had
 * measured nothing yet as it counted: it leaves no factor, but its agents have measured the jobs since.
 */
export interface Factors {
  readonly minutes: number | null
  readonly agents: number | null
}

/** A work of at most so many parts is a small one, whose bounds are closer. */
const few = 3
/** The bounds of the factor for the agents. A first session counts a few jobs alone, so without them it would be 17 to 52. */
const heldFor = (parts: number, factor: number): number => Math.max(1, Math.min(factor, parts <= few ? 3 : 5))

/**
 * How often the counted minutes really pass, for the time between two agents and for further repairs, and the most that an
 * earlier session makes of it: what one took beyond that came from parts its plan did not hold as it counted, and the next
 * plan holds its own. It is the middle of what 23 recorded sessions of 1 to 87 parts took, 1.7 times, taken to the next
 * whole. 21 of them took 1 to 4 times, which is half to twice the time told.
 */
const most = 2

/**
 * How often the counted agents really go out where no session left a factor, in a small work and behind a session that only
 * planned: all parts stand in the plan by then, so repairs and second looks alone come on top. The one recorded session
 * behind such a plan took 42 for 25, which is 1.5 times without the four that a stop had cost.
 */
const ofPlanned = 1.5

/** Two stretches of work with at most so many minutes between them count as one. */
const longestGap = 20
/** A count of fewer minutes than these says nothing of what comes: a first session is asked before anything is measured. */
const leastCount = 5

/** The lines of this kind of the session. */
export const linesIn = <K extends 'counted' | 'toldEnd' | 'weekFull'>(lines: readonly LogLine[], session: string, kind: K) =>
  lines.flatMap((line) => (line.session === session && isOfKind(line, kind) ? [line] : []))

/**
 * The factors of the newest of these earlier sessions that left one, or `null`. A session leaves none that was never
 * counted, that ended after one agent, or that was cut short, so that fewer than half of the agents it had counted went
 * out. Where none had measured anything as it counted, both are `null`.
 */
export function factorsOf(
  earlier: readonly Pick<Session, 'name'>[],
  helpers: readonly Helper[],
  lines: readonly LogLine[],
): Factors | null {
  let unmeasured: Factors | null = null
  for (const { name } of earlier.toReversed()) {
    const counted = linesIn(lines, name, 'counted')[0]
    const own = helpers.filter(({ session }) => session === name)
    if (counted === undefined || own.length < 2) continue
    const since = Date.parse(counted.at)
    const minutes = minutesAtWork(own, lines.filter(({ session }) => session === name), since)
    const sent = sentSince(own, since)
    if (minutes === 0 || sent * 2 < counted.agents) continue
    if (counted.minutes < leastCount) {
      unmeasured = { minutes: null, agents: null }
      continue
    }
    return {
      minutes: Math.max(1, Math.min(minutes / counted.minutes, most)),
      agents: heldFor(counted.parts, sent / Math.max(1, counted.agents)),
    }
  }
  return unmeasured
}

const sentSince = (helpers: readonly Helper[], since: number): number =>
  helpers.filter(({ dispatchedAt = '' }) => Date.parse(dispatchedAt) > since).length

/**
 * The agents, each as if it had gone out when its present round began, since what it took before that is behind it. A
 * message begins a round and leaves the time of the first in the record.
 */
export const inTheirRounds = (helpers: readonly Helper[], lines: readonly LogLine[]): readonly Helper[] =>
  helpers.map((one) => {
    const last = lines.findLast(({ kind, agent }) => kind === 'messaged' && agent === one.name)
    return last === undefined ? one : { ...one, dispatchedAt: last.at }
  })

/**
 * The agents but those who made drafts whose approval was taken back, so that the drafts count as still to be made. One at
 * work stays, and so does one whose round began after the approval, since it has made them anew. `helpers` are as
 * `inTheirRounds` gives them.
 */
export function withoutTakenBack(helpers: readonly Helper[], plan: Plan | null, rulings: readonly Ruling[] | undefined): readonly Helper[] {
  const approvedAt = new Map(
    takenBack(plan, rulings).map(({ id, requirements }) => {
      const evidence = (plan?.requirements ?? []).filter((one) => requirements.includes(one.id)).flatMap((one) => one.evidence ?? [])
      return [id, Math.max(...evidence.map(({ at }) => Date.parse(at)))]
    }),
  )
  return helpers.filter((one) => isUnderWay(one) || !(Date.parse(one.dispatchedAt ?? '') <= (approvedAt.get(one.item ?? '') ?? -Infinity)))
}

/** The rounds of an agent in milliseconds, each with its end, or `null` where the log holds none. */
function roundsOf({ name, dispatchedAt = '' }: Helper, lines: readonly LogLine[]): readonly { readonly from: number; readonly to: number | null }[] {
  const own = lines.filter(({ agent }) => agent === name)
  const ends = new Map(
    own.flatMap(({ kind, round, at }) => (kind === 'reported' || kind === 'ended' ? [[round, Date.parse(at)] as const] : [])),
  )
  const begins = own.flatMap(({ kind, round, at }) => (kind === 'messaged' ? [[round, Date.parse(at)] as const] : []))
  return [[1, Date.parse(dispatchedAt)] as const, ...begins].map(([round, from]) => ({ from, to: ends.get(round) ?? null }))
}

/** How many of these agents were at work at a moment. One that is no longer at work and has no end in the log counts as none. */
export const atWork = (helpers: readonly Helper[], lines: readonly LogLine[], moment: number): number =>
  helpers.filter((one) =>
    roundsOf(one, lines).some(({ from, to }) => from <= moment && (to === null ? isUnderWay(one) : to > moment)),
  ).length

/**
 * The minutes since then in which an agent ran, with the short gaps between them. A round whose end the log does not hold
 * counts nothing: Claude Code was closed while the agent worked, and nobody knows when.
 */
function minutesAtWork(helpers: readonly Helper[], lines: readonly LogLine[], since: number): number {
  const spans = helpers.flatMap((one) =>
    roundsOf(one, lines).flatMap(({ from, to: end }) => {
      const to = Math.min(end ?? 0, from + longestRound * 60_000)
      return to > Math.max(from, since) ? [{ from: Math.max(from, since), to }] : []
    }),
  )
  let whole = 0
  let until = -Infinity
  for (const { from, to } of spans.sort((one, other) => one.from - other.from)) {
    whole += Math.max(0, to - (from - until <= longestGap * 60_000 ? until : from))
    until = Math.max(until, to)
  }
  return whole / 60_000
}

/** What the plan holds of the session, however far it is. */
export interface Parts {
  readonly all: number
  readonly open: number
  /** The open ones that no agent has had yet, of which one can be put before another. */
  readonly toBegin: number
  /** The open ones that wait for the person's answer to a question on what they ask for. */
  readonly waiting: number
  /** The agents the level calls for in all, those that have gone out among them. */
  readonly planned: number
  /**
   * Whether each of the two, who builds and who reads, has reported in this session or is called for by nobody. What the
   * coordinator built itself has landed without the first. Whoever read the plan alone has read no part yet.
   */
  readonly isBegun: boolean
}

const isMade = (job: Job): boolean => job === 'build' || job === 'research'
const isRead = (job: Job): boolean => typeOf(job) === 'reviewer' || job === 'review-proof'

/** The same as it stood before anything was built. */
const asPlanned = (stand: Stand): Stand => {
  const { plan } = stand
  return { ...stand, plan: plan === null ? null : { ...plan, items: (plan.items ?? []).map(({ landed: _, ...item }) => item) }, helpers: [] }
}

/**
 * Each part of the session with whether it is still open, or `null` where it has no item. `rulings` are every one of the
 * work, by which the approval of drafts may have been taken back. Left out, each approval counts.
 */
export function listParts(stand: Stand, rulings?: readonly Ruling[]): readonly { readonly item: PlannedItem; readonly isOpen: boolean }[] | null {
  const { plan, session, helpers, kind } = stand
  const whole = toCome(asPlanned(stand))
  if (whole === null) return null
  const items = new Map((plan?.items ?? []).map((item) => [item.id, item]))
  const own = itemsOf(whole).flatMap((id) => items.get(id) ?? [])
  const waits = new Set([...itemsOf(toCome(stand) ?? []), ...helpers.filter(isUnderWay).map(({ item }) => item)])
  // What goes into no commit never lands, so it is done once nobody has to work on it, and drafts once they were approved too.
  const isToShow = (item: PlannedItem): boolean =>
    kind === 'build' && session.branch !== null && item.paths.length > 0 && plan !== null && !hasShownDrafts(item, plan, rulings)
  const isOpen = (item: PlannedItem): boolean => item.landed === undefined && (isToShow(item) || waits.has(item.id))
  return own.filter((item) => !isStage(item) || item.stage === 'slice').map((item) => ({ item, isOpen: isOpen(item) }))
}

/** The parts of the session and the agents they call for, or `null` where it has no item. `asked` are the open questions, and `rulings` is as `listParts` takes it. */
export function partsIn(stand: Stand, asked: readonly AskedPoint[] = [], rulings?: readonly Ruling[]): Parts | null {
  const { session, helpers } = stand
  const parts = listParts(stand, rulings)
  if (parts === null) return null
  const open = parts.filter(({ isOpen }) => isOpen).map(({ item }) => item)
  // Who reads the whole work once more comes last, so nothing waits for them to have begun.
  const called = toCome({ ...asPlanned(stand), final: null }) ?? []
  const reported = helpers.filter((one) => one.session === session.name && one.report !== null && !isPlanShows(one)).map(({ job }) => job)
  const isMet = (isMeant: (job: Job) => boolean): boolean =>
    !called.some(({ job }) => isMeant(job)) || reported.some((job) => isMeant(job as Job))
  const sentOut = new Set(helpers.filter((one) => isUnderWay(one) || one.report !== null).map(({ item }) => item))
  return {
    all: parts.length,
    open: open.length,
    toBegin: open.filter(({ id }) => !sentOut.has(id)).length,
    waiting: open.filter((item) => askedOf(item, asked).length > 0).length,
    planned: toCome(asPlanned(stand))?.length ?? 0,
    isBegun: (isMet(isMade) || parts.some(({ item }) => item.landed !== undefined)) && isMet(isRead),
  }
}

const itemsOf = (called: readonly CalledFor[]): readonly string[] => [
  ...new Set(called.flatMap(({ item }) => item ?? [])),
]

/** One figure: the likely one with the range behind it, or the least alone. */
export interface Reach {
  readonly from: number
  readonly likely: number | null
  readonly to: number | null
}

export interface Likely {
  /** What it goes by: the count alone, the count by a fixed factor, what the session before took, or an earlier work of the project. */
  readonly basis: 'count' | 'parts' | 'last' | 'work'
  /** From now on. */
  readonly minutes: Reach
  /** The agents still to come. */
  readonly agents: Reach
}

/** What is known as somebody asks. */
export interface Asked {
  readonly forecast: Pick<Forecast, 'minutes' | 'toCome'>
  readonly parts: Parts
  readonly factors: Factors | null
  /** Whether the factors are those of another work, whose time is a rough one. */
  readonly isOfOtherWork: boolean
  /** Whether an earlier session of the work only planned it. */
  readonly isPlanned?: boolean
  readonly session: string
  readonly helpers: readonly Helper[]
  readonly lines: readonly LogLine[]
  /** Whether a time that was told still lies ahead. It moves then where the plan grows, and waits for no part to land. */
  readonly stands?: boolean
}

/** The likely end, or `null` where nothing measured says one. */
export function likelyOf({ forecast, parts, factors, isOfOtherWork, isPlanned = false, session, helpers, lines, stands = false }: Asked): Likely | null {
  const { minutes, toCome: called } = forecast
  if (minutes === null || (factors === null && !parts.isBegun)) return null
  const isSmall = parts.all <= few
  if (factors === null && !isSmall && !stands && (parts.all - parts.open) * 4 < parts.all) {
    const least = (from: number): Reach => ({ from, likely: null, to: null })
    return { basis: 'count', minutes: least(minutes), agents: least(called.length) }
  }
  const times = heldFor(parts.all, factors?.agents ?? (isSmall || isPlanned ? ofPlanned : 5))
  const reach = (count: number, least: number): Reach => {
    const likely = Math.max(count * times, least)
    if (isSmall) return { from: count, likely, to: Math.max(3 * count, likely) }
    // A guess by the first parts alone names what was counted as the least.
    return { from: factors === null ? count : likely / 2, likely, to: 1.5 * likely }
  }
  const likely = minutes * (factors?.minutes ?? most)
  const counted = linesIn(lines, session, 'counted')[0]
  const own = helpers.filter((one) => one.session === session)
  const agentsLeft =
    counted === undefined || called.length === 0 || parts.all < counted.parts
      ? 0
      : counted.agents * times - sentSince(own, Date.parse(counted.at))
  return {
    basis: isOfOtherWork ? 'work' : (factors?.minutes ?? null) === null ? 'parts' : 'last',
    minutes: { from: likely / 2, likely, to: 2 * likely },
    agents: reach(called.length, agentsLeft),
  }
}

/** The end an answer names, or the least where it names no likely one, in minutes from now. */
export const endIn = ({ minutes }: Likely): number => minutes.likely ?? minutes.from

/** A moment as it is told so many minutes before it: to five of them, or from about an hour on to the half hour. */
export const toldAt = (moment: number, minutes: number): string => {
  const step = (minutes < 57.5 ? 5 : 30) * 60_000
  return timeAt(Math.round(moment / step) * step)
}

/** The end an answer tells, `null` where it names the least alone, which is told as no moment. */
const toldEndOf = (likely: Likely, now: number): string | null =>
  likely.minutes.likely === null ? null : toldAt(now + likely.minutes.likely * 60_000, likely.minutes.likely)

/**
 * The ends told in this session, in their order and whichever conversation told them: the moment as it was named, and how
 * many parts the plan held then. `isLeast` is whether that was the least the work can take, or was taken back since.
 */
export const saidIn = (lines: readonly LogLine[], session: string) =>
  linesIn(lines, session, 'toldEnd').flatMap(({ at, end, parts, as }) =>
    as.includes('noneLeft') ? [] : [{ at, end, parts, as, isLeast: as.includes('least') || as.includes('gone') }],
  )
/** An end of a session as somebody was told it. */
export type SaidEnd = ReturnType<typeof saidIn>[number]

/** Whether an end so close is told in minutes, since a time of the clock would be past before it is read. */
export const isNear = (end: string, now: number): boolean => Date.parse(end) - now <= 5 * 60_000

/** Whether the end was told as a time of the clock, and not as due any moment or in a few minutes. */
export const hasClock = ({ end, at, isLeast }: SaidEnd): boolean => !isLeast && !isNear(end, Date.parse(at))

/** With how many agents planned in all the person last heard that no further one is, `null` where an end was told since. */
export const leftIn = (lines: readonly LogLine[], session: string): number | null =>
  linesIn(lines, session, 'toldEnd').findLast(({ as }) => !as.includes('gone'))?.agents ?? null

/** How an end differs from the one last told: `gone` where a time was told and none can be told any more. */
export type Move = 'first' | 'same' | 'later' | 'earlier' | 'gone'

/** What is counted, in `least` minutes from now, as it would be told. */
const leastAt = (least: number, now: number): number => Date.parse(toldAt(now + least * 60_000, least))

/** Whether the end last told is no later than what is counted now, in `least` minutes. */
export const isDue = ({ end }: SaidEnd, now: number, least: number): boolean => Date.parse(end) <= leastAt(least, now)

/**
 * Whether the end has moved so far that the person has to hear it, both ends taken as they are told. A later one counts from
 * a quarter of an hour on, or where the one told lies before what is counted now, in `least` minutes. An earlier one is
 * seldom right, so it counts from half an hour on, only where even the far end of its range lies before the one told, and not
 * within a quarter of an hour of that one: a time told anew that soon goes up and down with each agent that ends.
 * As long as the time rests on another session alone, which is until this one has begun, a quarter of an hour is enough.
 * Either way it has to be a quarter of the minutes left. That it is due any moment is told once, however long that lasts.
 */
export function moveOf(likely: Likely, said: SaidEnd | null, now: number, least = 0, isBegun = true): Move {
  // Behind a least alone the first time is no other time than one told before.
  if (said === null || (said.isLeast && likely.minutes.likely !== null)) return 'first'
  if (!said.isLeast && likely.minutes.likely === null) return 'gone'
  const minutes = endIn(likely)
  if (minutes < 1 && said.as.includes('anyMoment')) return 'same'
  const end = toldEndOf(likely, now)
  const moved = ((end === null ? now + minutes * 60_000 : Date.parse(end)) - Date.parse(said.end)) / 60_000
  const isFar = (from: number): boolean => Math.abs(moved) >= Math.max(from, minutes / 4)
  if (moved > 0) return isFar(15) || Date.parse(said.end) < leastAt(least, now) ? 'later' : 'same'
  const isBeyond = Date.parse(said.end) > now + (likely.minutes.to ?? minutes) * 60_000
  const hasHeld = now - Date.parse(said.at) >= 15 * 60_000
  return (isBegun ? isFar(30) && isBeyond && hasHeld : isFar(15)) ? 'earlier' : 'same'
}

/**
 * What an answer tells, with the moment it names: the end told last where it has hardly moved, so that every answer names one
 * end. Where that moment has just passed the work is due any time.
 */
export function asTold(likely: Likely, said: SaidEnd | null, move: Move, now: number): { readonly likely: Likely; readonly end: string | null } {
  const { from, likely: reckoned, to } = likely.minutes
  if (said === null || said.isLeast || move !== 'same' || reckoned === null || to === null) return { likely, end: toldEndOf(likely, now) }
  // The moment kept is a rounded one, so it can lie ahead of one told as due any moment.
  const isStillDue = said.as.includes('anyMoment') && reckoned < 1
  const minutes = isStillDue ? reckoned : Math.max((Date.parse(said.end) - now) / 60_000, Math.min(reckoned, 1))
  return { likely: { ...likely, minutes: { from: Math.min(from, minutes), likely: minutes, to: Math.max(to, minutes) } }, end: said.end }
}

/** How the week stands and what the agents still to come are likely to take of it, in points. */
export interface WeekNeed {
  readonly share: number
  readonly stop: number
  readonly need: number
  /** The share of it that falls into this week, from 0 to 1, since the week may begin anew before the work is done. */
  readonly within: number
  /** Whether the session may go on with extra usage. */
  readonly hasExtra: boolean
}

/**
 * Whether what is left takes the week past the stop. Above it the stop itself says what still goes out, and extra usage
 * carries the work past a stop of 100.
 */
export const isTooMuch = ({ share, stop, need, within, hasExtra }: WeekNeed): boolean =>
  share < stop && share + need * within > stop && !(stop === 100 && hasExtra)

/**
 * What the stop and the extra usage were as the coordinator was last told that in this session, or `null`: in the week that
 * ends at `resetsAt`, or in any where it is left out.
 */
export const fullIn = (lines: readonly LogLine[], session: string, resetsAt?: string | null) =>
  linesIn(lines, session, 'weekFull').findLast(({ at }) => resetsAt === undefined || isOfWeek(at, resetsAt)) ?? null

type Stop = Pick<WeekNeed, 'share' | 'stop' | 'hasExtra'>
export const isSameStop = (one: LogFields<'weekFull'>, { stop, hasExtra }: Stop): boolean => one.stop === stop && one.hasExtra === hasExtra

/** Whether a moment lies in the week that ends at `resetsAt`, which is `null` right after a reset. */
const isOfWeek = (at: string, resetsAt: string | null): boolean =>
  resetsAt !== null && Date.parse(resetsAt) - 7 * 24 * 60 * 60_000 <= Date.parse(at)

/**
 * Whether the pause at the weekly stop with which the end was last told has been since. It has once the week began anew, and
 * once the share is past the stop of that time where another one counts now, by which the person let the work go on. Where
 * nobody knows, one whose moment has passed lies behind it: where the week is not known, and where the work runs to the
 * limit and no stop before that is on record.
 */
export function hasPaused(
  { as, end, at }: SaidEnd,
  week: (Stop & { readonly resetsAt: string | null }) | null,
  full: LogFields<'weekFull'> | null,
  now: number,
): boolean {
  if (!as.includes('paused')) return false
  if (week !== null && !isOfWeek(at, week.resetsAt)) return true
  if (week === null || (full === null && week.stop === 100)) return Date.parse(end) < now
  return full !== null && week.share >= full.stop && !isSameStop(full, week)
}

/** What an answer says of a pause at the weekly stop. */
export interface PauseStand {
  /** Whether one lies ahead, so that the end is named as the one without it. */
  readonly isAhead: boolean
  /** What is new of it beside the end last told: that one comes, or that the one told will probably not. */
  readonly move: 'comes' | 'goes' | null
}

/**
 * Whether a pause lies ahead. One that was told goes only where the far end of what is needed fits as well, or it would go
 * and come back, and it stands where nothing is known of the week. Above the stop the stop itself says what goes on, and
 * extra usage carries the work past one of 100: none comes there, which is no news of the work.
 */
export function pauseOf(said: SaidEnd | null, need: WeekNeed | null, most: number | null): PauseStand {
  // Beside a least the person heard of the week alone, and of no end that a pause could change.
  const wasTold = said?.as.includes('paused') === true && !said.isLeast
  if (need === null) return { isAhead: wasTold, move: null }
  if (isTooMuch(need)) return { isAhead: true, move: said !== null && !said.isLeast && !wasTold ? 'comes' : null }
  if (!wasTold || need.share >= need.stop || (need.stop === 100 && need.hasExtra)) return { isAhead: false, move: null }
  const isAhead = most === null || isTooMuch({ ...need, need: most })
  return { isAhead, move: isAhead ? null : 'goes' }
}
