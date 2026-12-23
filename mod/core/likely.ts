// What a session will really take: what `forecastOf` counts, corrected by what the last session took beyond its own count.
// Over 36 moments of nine recorded sessions the count alone was off by about 6 times and this by about 1.7.
import type { CalledFor, Forecast, Stand } from './forecast.ts'
import { isUnderWay, toCome } from './forecast.ts'
import { typeOf, type Job } from './jobs.ts'
import { isStage } from './readers.ts'
import { type Helper, isOfKind, type LogFields, type LogLine, type PlannedItem, type Session } from './records.ts'

/** How often an earlier session took what it had first counted, in minutes and in agents. */
export interface Factors {
  readonly minutes: number
  readonly agents: number
}

/** A work of at most so many parts is a small one, whose bounds are closer. */
const few = 3
/** The bounds of a factor. A first session counts a few jobs alone, so without them its factor would be 17 to 52. */
const heldFor = (parts: number, factor: number): number => Math.max(1, Math.min(factor, parts <= few ? 3 : 5))

/** Two stretches of work with at most so many minutes between them count as one. */
const longestGap = 20
/** An agent's round counts at most so many minutes. The longest on record took 252; a computer that slept makes one longer. */
const longestRound = 300
/** A count of fewer minutes than these says nothing of what comes, so it is taken as these. */
const leastCount = 5

/** The first line of this kind of the session, or `null`. */
export const firstOf = <K extends 'counted' | 'toldEnd'>(lines: readonly LogLine[], session: string, kind: K) =>
  lines.find((line): line is LogLine & { readonly kind: K } & LogFields<K> => line.session === session && isOfKind(line, kind)) ?? null

/**
 * The factors of the newest of these earlier sessions that left one, or `null`. A session leaves none that was written
 * before the count was, or that ended after one agent.
 */
export function factorsOf(
  earlier: readonly Pick<Session, 'name'>[],
  helpers: readonly Helper[],
  lines: readonly LogLine[],
): Factors | null {
  for (const { name } of earlier.toReversed()) {
    const counted = firstOf(lines, name, 'counted')
    const own = helpers.filter(({ session }) => session === name)
    if (counted === null || own.length < 2) continue
    const since = Date.parse(counted.at)
    const minutes = minutesAtWork(own, lines.filter(({ session }) => session === name), since)
    if (minutes === 0) continue
    return {
      minutes: heldFor(counted.parts, minutes / Math.max(leastCount, counted.minutes)),
      agents: heldFor(counted.parts, sentSince(own, since) / Math.max(1, counted.agents)),
    }
  }
  return null
}

const sentSince = (helpers: readonly Helper[], since: number): number =>
  helpers.filter(({ dispatchedAt = '' }) => Date.parse(dispatchedAt) > since).length

/**
 * The minutes since then in which an agent ran, with the short gaps between them. A round whose end the log does not hold
 * counts nothing: Claude Code was closed while the agent worked, and nobody knows when.
 */
function minutesAtWork(helpers: readonly Helper[], lines: readonly LogLine[], since: number): number {
  const spans = helpers.flatMap(({ name, dispatchedAt = '' }) => {
    const own = lines.filter(({ agent }) => agent === name)
    const ends = new Map(
      own.flatMap(({ kind, round, at }) => (kind === 'reported' || kind === 'ended' ? [[round, Date.parse(at)] as const] : [])),
    )
    const begins = own.flatMap(({ kind, round, at }) => (kind === 'messaged' ? [[round, Date.parse(at)] as const] : []))
    return [[1, Date.parse(dispatchedAt)] as const, ...begins].flatMap(([round, from]) => {
      const to = Math.min(ends.get(round) ?? 0, from + longestRound * 60_000)
      return to > Math.max(from, since) ? [{ from: Math.max(from, since), to }] : []
    })
  })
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
  /** The agents the level calls for in all, those that have gone out among them. */
  readonly planned: number
  /** Whether each of the two, who builds and who reads, has reported in this session or is called for by nobody. */
  readonly isBegun: boolean
}

const isMade = (job: Job): boolean => job === 'build' || job === 'research'
const isRead = (job: Job): boolean => typeOf(job) === 'reviewer' || job === 'review-proof'

/** The parts of the session and the agents they call for, or `null` where it has no item. */
export function partsIn(stand: Stand): Parts | null {
  const { plan, session, helpers, kind } = stand
  const items = new Map((plan?.items ?? []).map((item) => [item.id, item]))
  const unlanded = plan === null ? null : { ...plan, items: [...items.values()].map(({ landed: _, ...item }) => item) }
  const whole = toCome({ ...stand, plan: unlanded, helpers: [] })
  if (whole === null) return null
  const own = itemsOf(whole).flatMap((id) => items.get(id) ?? [])
  const parts = own.filter((item) => !isStage(item) || item.stage === 'slice')
  const waits = new Set([...itemsOf(toCome(stand) ?? []), ...helpers.filter(isUnderWay).map(({ item }) => item)])
  // What goes into no commit never lands, so it is done once nobody has to work on it.
  const lands = ({ paths }: PlannedItem): boolean => kind === 'build' && session.branch !== null && paths.length > 0
  const isOpen = (item: PlannedItem): boolean => item.landed === undefined && (lands(item) || waits.has(item.id))
  const reported = helpers.filter((one) => one.session === session.name && one.report !== null).map(({ job }) => job)
  const isMet = (isMeant: (job: Job) => boolean): boolean =>
    !whole.some(({ job }) => isMeant(job)) || reported.some((job) => isMeant(job as Job))
  return {
    all: parts.length,
    open: parts.filter(isOpen).length,
    planned: whole.length,
    isBegun: isMet(isMade) && isMet(isRead),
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
  /** What it goes by: the count alone, the first parts of this session, or the session before. */
  readonly basis: 'count' | 'parts' | 'last'
  /** From now on. */
  readonly minutes: Reach
  /** The agents still to come. */
  readonly agents: Reach
}

/** What is known as somebody asks. `now` is in milliseconds. */
export interface Asked {
  readonly forecast: Pick<Forecast, 'minutes' | 'toCome'>
  readonly parts: Parts
  readonly factors: Factors | null
  readonly session: string
  readonly helpers: readonly Helper[]
  readonly lines: readonly LogLine[]
  readonly now: number
}

/** The likely end, or `null` where nothing measured says one. */
export function likelyOf({ forecast, parts, factors, session, helpers, lines, now }: Asked): Likely | null {
  const { minutes, toCome: called } = forecast
  if (minutes === null || (factors === null && !parts.isBegun)) return null
  const isSmall = parts.all <= few
  if (factors === null && !isSmall && (parts.all - parts.open) * 4 < parts.all) {
    const least = (from: number): Reach => ({ from, likely: null, to: null })
    return { basis: 'count', minutes: least(minutes), agents: least(called.length) }
  }
  const guess = isSmall ? 1.5 : 5
  const factor = factors ?? { minutes: guess, agents: guess }
  const reach = (count: number, times: number, least: number): Reach => {
    const likely = Math.max(count * heldFor(parts.all, times), least)
    if (isSmall) return { from: count, likely, to: Math.max(3 * count, likely) }
    // A guess by the first parts alone names what was counted as the least.
    return { from: factors === null ? count : likely / 2, likely, to: 1.5 * likely }
  }
  // Neither falls below what was first told, or the end would jump back and forth as the count shrinks.
  const told = firstOf(lines, session, 'toldEnd')
  const counted = firstOf(lines, session, 'counted')
  const own = helpers.filter((one) => one.session === session)
  const agentsLeft =
    counted === null || called.length === 0
      ? 0
      : counted.agents * heldFor(parts.all, factor.agents) - sentSince(own, Date.parse(counted.at))
  return {
    basis: factors === null ? 'parts' : 'last',
    minutes: reach(minutes, factor.minutes, told === null ? 0 : (Date.parse(told.end) - now) / 60_000),
    agents: reach(called.length, factor.agents, agentsLeft),
  }
}

/** Whether an end that is so many minutes away lies elsewhere than the one last named, by a quarter of these minutes. */
export function hasMoved(minutes: number, said: string | null, now: number): boolean {
  if (said === null) return true
  const moved = Math.abs(minutes - (Date.parse(said) - now) / 60_000)
  // The times are told to five minutes, so a smaller move shows nowhere.
  return moved >= Math.max(5, minutes / 4)
}

/** How the week stands and what the agents still to come are likely to take of it, in points. */
export interface WeekNeed {
  readonly share: number
  readonly stop: number
  readonly need: number
  /** Whether the session may go on with extra usage. */
  readonly hasExtra: boolean
}

/**
 * Whether what is left takes the week past the stop. Above it the stop itself says what still goes out, and extra usage
 * carries the work past a stop of 100.
 */
export const isTooMuch = ({ share, stop, need, hasExtra }: WeekNeed): boolean =>
  share < stop && share + need > stop && !(stop === 100 && hasExtra)

/** Whether the coordinator was told that in this work, and the stop and the extra usage are as they were then. */
export const wasTold = ({ stop, hasExtra }: WeekNeed, lines: readonly LogLine[]): boolean => {
  const last = lines.flatMap((line) => (isOfKind(line, 'weekFull') ? [line] : [])).at(-1)
  return last?.stop === stop && last.hasExtra === hasExtra
}
