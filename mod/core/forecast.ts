// When a session will be done, which agents it still takes and what they take of the week, from measured figures alone.
import type { Job } from './jobs.ts'
import type { Helper, LogLine, Plan, PlannedItem, PlannedSession, Session } from './records.ts'
import { readSource } from './sources.ts'

/** An agent the level of a session calls for. */
export interface CalledFor {
  /** The id of its item, or `null` for a reader of the whole while the plan has no item for the review. */
  readonly item: string | null
  readonly job: Job
}

/** What `toCome` and `forecastOf` look at. `helpers` are the records of all agents of the work. */
export interface Stand {
  readonly plan: Plan | null
  readonly session: Pick<Session, 'name' | 'way'>
  readonly helpers: readonly Helper[]
}

/** The sessions of the plan that were not given up. */
export const standingSessions = (plan: Plan | null): readonly PlannedSession[] =>
  (plan?.sessions ?? []).filter(({ state }) => state !== 'dropped')

// The agents a level calls for

/** An agent that is called for, with the record of the one that has reported on it or is at work on it. */
interface Place extends CalledFor {
  readonly agent: Helper | null
}

/** The agents of one item. Its readers go out once it is built, and what waits for it begins once they are done. */
interface Row {
  readonly item: PlannedItem
  readonly build: readonly Place[]
  readonly readers: readonly Place[]
}

interface Places {
  readonly rows: readonly Row[]
  /** Those who take the result as a whole, once every item is done. */
  readonly whole: readonly Place[]
}

const areTexts = (paths: readonly string[]): boolean => paths.every((path) => /\.(?:mdx?|txt)$/iu.test(path))

/** The two jobs of which `guide/review.md` gives an item one, by what its paths are. */
const oneOfTwo: readonly Job[] = ['review-code', 'review-words']

const isUnderWay = ({ state }: Helper): boolean => state === 'dispatched' || state === 'running'

/** Who does one of these jobs: an agent at work on it, or else one that reported. One that ended without does not. */
function doerOf(agents: readonly Helper[], jobs: readonly string[]): Helper | null {
  const given = agents.filter(({ job }) => jobs.includes(job ?? ''))
  return given.find(isUnderWay) ?? given.find(({ report }) => report !== null) ?? null
}

/**
 * The agents that `guide/review.md` has at the level of this session, with those of the plan session by
 * `guide/planning.md`, or `null` where the session has no item. It counts one agent where the page leaves the number to
 * what is found, as for each flow, and leaves out the stage that ends a work of several sessions. The plan does not say
 * which change the coordinator makes itself, so an item counts an agent that builds it until it has landed without one.
 */
function placesOf({ plan, session, helpers }: Stand): Places | null {
  const { items = [], requirements = [] } = plan ?? {}
  const known = new Map(requirements.map((one) => [one.id, one]))
  const standing = items.filter(({ dropped }) => dropped === undefined)
  // Orders about no single item go on an item of the review's own.
  const isReview = (item: PlannedItem): boolean =>
    item.requirements.some((id) => readSource(known.get(id)?.source ?? '')?.derived === 'the review')
  const isOwn = (item: PlannedItem): boolean => {
    const owners = item.requirements.flatMap((id) => known.get(id)?.session ?? [])
    return owners.length === 0 || owners.includes(session.name)
  }
  const own = standing.filter((item) => isOwn(item) && !isReview(item))
  if (own.length === 0) return null

  const isPlanSession = session.name.endsWith('-plan')
  const isQuick = session.way === 'quick'
  const isThorough = session.way === 'thorough'
  const changing = own.filter(({ paths }) => paths.length > 0)
  /** With one item there is no whole beside it, so its own readers take that too. */
  const isSingle = own.length === 1 && changing.length === 1

  const readersOf = ({ paths }: PlannedItem): readonly Job[] => {
    if (isQuick || paths.length === 0) return []
    if (isPlanSession) return ['read-plan']
    const reading = areTexts(paths) ? 'review-words' : 'review-code'
    return isThorough && isSingle ? [reading, 'review-proof', 'exercise'] : [reading]
  }
  const readersOfWhole = (): readonly Job[] => {
    if (isQuick || isPlanSession || isSingle) return []
    if (isThorough) return ['review-intent', 'review-code', 'review-words', 'review-proof', 'exercise']
    return [changing.length === 0 ? 'review-proof' : 'review-code']
  }

  const rows = own.map((item): Row => {
    const agents = helpers.filter((one) => one.item === item.id)
    const placeOf = (job: Job): Place => ({
      item: item.id,
      job,
      agent: doerOf(agents, oneOfTwo.includes(job) ? oneOfTwo : [job]),
    })
    const wasBuilt = agents.some(({ job }) => job === 'build' || job === 'fix')
    const readers = readersOf(item).map(placeOf)
    const builder = item.paths.length === 0 ? 'research' : 'build'
    if (item.landed === undefined) return { item, build: [placeOf(builder)], readers }
    // A writer's work lands once it was read. The coordinator's own change is recorded first and read then.
    return { item, build: [], readers: wasBuilt ? [] : readers }
  })
  const ids = new Set(own.map(({ id }) => id))
  const ofWhole = helpers.filter((one) => one.session === session.name && !ids.has(one.item ?? ''))
  const item = standing.find(isReview)?.id ?? null
  return { rows, whole: readersOfWhole().map((job) => ({ item, job, agent: doerOf(ofWhole, [job]) })) }
}

const allOf = ({ rows, whole }: Places): readonly Place[] => [
  ...rows.flatMap(({ build, readers }) => [...build, ...readers]),
  ...whole,
]
const isMissing = ({ agent }: Place): boolean => agent === null

/**
 * The agents this session's level still calls for, in the order they go out, or `null` where the session has no item.
 * One that runs is no longer among them, nor is one whose report is in.
 */
export function toCome(stand: Stand): readonly CalledFor[] | null {
  const places = placesOf(stand)
  return places === null
    ? null
    : allOf(places)
        .filter(isMissing)
        .map(({ item, job }) => ({ item, job }))
}

// The end

/**
 * The minutes an agent of each job takes: the mean from its start to its report over the agents of this session, or,
 * where none of that job has reported in it, over those of the sessions before. Only a first round counts, since a later
 * one is a repair, which is shorter.
 */
export function minutesByJob(
  helpers: readonly Helper[],
  lines: readonly LogLine[],
  session: string,
): ReadonlyMap<string, number> {
  const reports = new Map(
    lines.flatMap(({ kind, agent, round, at }) => (kind === 'reported' && round === 1 ? [[agent, at] as const] : [])),
  )
  const times = helpers.flatMap(({ name, job, dispatchedAt, session: own }) => {
    const reportedAt = reports.get(name)
    if (job === undefined || job === null || dispatchedAt === undefined || reportedAt === undefined) return []
    return [{ job, isHere: own === session, minutes: minutesFrom(dispatchedAt, Date.parse(reportedAt)) }]
  })
  return new Map(
    times.map(({ job }) => {
      const all = times.filter((one) => one.job === job)
      const here = all.filter(({ isHere }) => isHere)
      const counted = here.length > 0 ? here : all
      return [job, counted.reduce((sum, { minutes }) => sum + minutes, 0) / counted.length]
    }),
  )
}

const minutesFrom = (at: string, to: number): number => (to - Date.parse(at)) / 60_000

export interface Forecast {
  /** The jobs of the agents to come. */
  readonly toCome: readonly Job[]
  /** Whether none of them is left and none is at work. */
  readonly isDone: boolean
  /** Until the last of these agents and of those at work is done, or `null` where it was not measured. */
  readonly minutes: number | null
  /** The jobs of these agents that nobody has measured yet. */
  readonly unmeasured: readonly Job[]
}

/**
 * How long the session's agents still need, where each goes out as soon as what it waits for is done, or `null` where
 * the session has no item. `now` is in milliseconds.
 */
export function forecastOf(stand: Stand, minutes: ReadonlyMap<string, number>, now: number): Forecast | null {
  const places = placesOf(stand)
  if (places === null) return null
  const all = allOf(places)
  const unmeasured = new Set<Job>()
  const left = ({ job, agent }: Place): number => {
    if (agent !== null && !isUnderWay(agent)) return 0
    const whole = minutes.get(agent?.job ?? job)
    if (whole === undefined) unmeasured.add(job)
    return (whole ?? 0) - (agent?.dispatchedAt === undefined ? 0 : minutesFrom(agent.dispatchedAt, now))
  }
  /** Never below 0, since an agent that has worked for longer than its job takes counts as done any moment. */
  const longest = (some: readonly number[]): number => Math.max(0, ...some)

  const rows = new Map(places.rows.map((row) => [row.item.id, row]))
  const ends = new Map<string, number>()
  /** When the item is done. In a circle, which `plan` refuses and an older plan may hold, that is never. */
  const endOf = (row: Row): number => {
    const known = ends.get(row.item.id)
    if (known !== undefined) return known
    ends.set(row.item.id, Infinity)
    const before = (row.item.after ?? []).flatMap((id) => rows.get(id) ?? [])
    const end = longest(before.map(endOf)) + longest(row.build.map(left)) + longest(row.readers.map(left))
    ends.set(row.item.id, end)
    return end
  }
  const end = longest(places.rows.map(endOf)) + longest(places.whole.map(left))
  return {
    toCome: all.filter(isMissing).map(({ job }) => job),
    isDone: all.every(({ agent }) => agent !== null && !isUnderWay(agent)),
    minutes: unmeasured.size > 0 || end === Infinity ? null : end,
    unmeasured: [...unmeasured],
  }
}

// The share of the week

/** A figure of the week as Claude Code gives it. */
interface Reading {
  readonly percent: number
  readonly resetsAt: string | null
}

interface WeekLine extends Reading {
  readonly at: string
  /** How many agents the session had sent out. */
  readonly agents: number
}

/** The line of a session's start and the one of its end, each only where the log holds it. */
function readingsIn(lines: readonly LogLine[], session: string, when: 'start' | 'end'): WeekLine | null {
  for (const line of lines) {
    const { kind, at, percent, resetsAt, agents } = line
    if (kind !== 'usage' || line.session !== session || line.when !== when) continue
    if (typeof percent !== 'number' || typeof agents !== 'number') continue
    return { at, percent, agents, resetsAt: typeof resetsAt === 'string' ? resetsAt : null }
  }
  return null
}

/** The points for each agent between two readings, or `null` where they say nothing of these agents. */
function pointsBetween(start: Reading, end: Reading, agents: number): number | null {
  const isOneWeek = start.resetsAt !== null && start.resetsAt === end.resetsAt
  return isOneWeek && end.percent > start.percent && agents > 0 ? (end.percent - start.percent) / agents : null
}

/** The points for each agent of every session with both lines, the oldest first. */
function measuredPoints(lines: readonly LogLine[]): readonly number[] {
  return [...new Set(lines.map(({ session }) => session))].flatMap((session) => {
    const start = readingsIn(lines, session, 'start')
    const end = readingsIn(lines, session, 'end')
    return start === null || end === null ? [] : (pointsBetween(start, end, end.agents - start.agents) ?? [])
  })
}

/** The points of the week for each agent, as the last session measured them that could, or `null`. */
export const pointsForEach = (lines: readonly LogLine[]): number | null => measuredPoints(lines).at(-1) ?? null

/**
 * The most points for each agent that any session of the work took, or `null`. The one at hand counts from its start to
 * `now`, which is `null` where there is no reading, over those of its agents alone that went out since and have ended,
 * since one just sent out has used nothing yet.
 */
export function dearestRate(
  lines: readonly LogLine[],
  helpers: readonly Helper[],
  session: string,
  now: Reading | null,
): number | null {
  const start = readingsIn(lines, session, 'start')
  const ended = helpers.filter(
    (one) =>
      start !== null &&
      one.session === session &&
      !isUnderWay(one) &&
      Date.parse(one.dispatchedAt ?? '') >= Date.parse(start.at),
  )
  const soFar = start === null || now === null ? null : pointsBetween(start, now, ended.length)
  const all = [...measuredPoints(lines), ...(soFar === null ? [] : [soFar])]
  return all.length === 0 ? null : Math.max(...all)
}
