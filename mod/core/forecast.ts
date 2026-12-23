// When a session will be done, which agents it still takes and what they take of the week, from measured figures alone.
import type { Job } from './jobs.ts'
import { hasNothingLeft } from './ready.ts'
import type { Helper, LogLine, Plan, PlannedItem, PlannedSession, Session, Work } from './records.ts'
import { readSource } from './sources.ts'

/** An agent the level of a session calls for. */
export interface CalledFor {
  /** The id of its item, or `null` for a reader of the whole while the plan has no item for the review. */
  readonly item: string | null
  readonly job: Job
}

/** What `toCome` and `forecastOf` look at. `helpers` are the records of all agents of the work. */
export interface Stand {
  readonly kind: Work['kind']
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
  /** Those of one list go out together, and each list behind the one before it. */
  readonly readers: readonly (readonly Place[])[]
}

interface Places {
  readonly rows: readonly Row[]
  /** Those who take the result as a whole, once every item is done. */
  readonly whole: readonly Place[]
}

const areTexts = (paths: readonly string[]): boolean =>
  paths.length > 0 && paths.every((path) => /\.(?:mdx?|txt)$/iu.test(path))

/** The two jobs of which `guide/review.md` gives an item one, by what its paths are. */
const oneOfTwo: readonly string[] = ['review-code', 'review-words']

/** Whether an agent's record reads `dispatched` or `running`, as one that was not seen to end. */
export const isUnderWay = ({ state }: Helper): boolean => state === 'dispatched' || state === 'running'

/** Who does a task: an agent at work on it, or else one that reported. One that ended without a report does not. */
const doerOf = (agents: readonly Helper[]): Helper | null =>
  agents.find(isUnderWay) ?? agents.find(({ report }) => report !== null) ?? null

/**
 * The agents this session's level calls for, or `null` where the session has no item. Where the page that names them
 * leaves their number to what the coordinator finds, one agent counts, as for the flows, or none, as for the stage that
 * ends a work of several sessions.
 */
function placesOf(stand: Stand): Places | null {
  const { items = [], requirements = [] } = stand.plan ?? {}
  const { name } = stand.session
  const known = new Map(requirements.map((one) => [one.id, one]))
  // Orders about no single item go on an item of the review's own, which each session has for itself.
  const isReview = (item: PlannedItem): boolean =>
    item.requirements.some((id) => readSource(known.get(id)?.source ?? '')?.derived === 'the review')
  const isOfSession = (item: PlannedItem): boolean => {
    const owners = item.requirements.flatMap((id) => known.get(id)?.session ?? [])
    return item.dropped === undefined && (owners.length === 0 || owners.includes(name))
  }
  const isOwn = (item: PlannedItem): boolean =>
    isOfSession(item) && !(stand.plan !== null && hasNothingLeft(item, stand.plan, [name]))
  const own = items.filter((item) => isOwn(item) && !isReview(item))
  if (own.length === 0) return items.some((item) => isOfSession(item) && !isReview(item)) ? { rows: [], whole: [] } : null
  // The kind of a work is `plan` for as long as its one session only plans, as `isPlanning` has it.
  if (stand.kind === 'plan') return { rows: rowsOfPlanning(stand, own), whole: [] }

  const singles = new Set(items.filter((item) => !isReview(item)).map(({ id }) => id))
  const ofWhole = stand.helpers.filter((one) => one.session === name && !singles.has(one.item ?? ''))
  const review = items.find((item) => isReview(item) && isOwn(item))?.id ?? null
  return placesOfBuilding(stand, own, { item: review, agents: ofWhole })
}

/**
 * By `guide/review.md`. The plan does not say which change the coordinator makes itself, so an item counts an agent
 * that builds it until it has landed without one. In a review of something that exists nothing is built.
 */
function placesOfBuilding(
  { kind, session, helpers }: Stand,
  own: readonly PlannedItem[],
  review: { readonly item: string | null; readonly agents: readonly Helper[] },
): Places {
  const isBuilt = kind !== 'review'
  const isThorough = session.way === 'thorough'
  const read = session.way === 'quick' ? [] : own.filter(({ paths }) => !isBuilt || paths.length > 0)
  /** With one item there is no whole beside it, so its own readers take that too. */
  const isSingle = own.length === 1 && read.length === 1

  const rows = own.map((item): Row => {
    const { id, paths, landed } = item
    const agents = helpers.filter((one) => one.item === id)
    const placeOf = (job: Job, jobs: readonly string[] = [job]): Place => ({
      item: id,
      job,
      agent: doerOf(agents.filter((one) => jobs.includes(one.job ?? ''))),
    })
    const reader = placeOf(areTexts(paths) ? 'review-words' : 'review-code', oneOfTwo)
    const readers = isThorough && isSingle ? [reader, placeOf('review-proof'), placeOf('exercise')] : [reader]
    // A writer's work lands once it was read. The coordinator's own change is recorded first and read then.
    const wasRead = landed !== undefined && agents.some(({ job }) => job === 'build' || job === 'fix')
    const builder = paths.length > 0 ? placeOf('build') : studyOf(id, helpers)
    return {
      item,
      build: isBuilt && landed === undefined ? [builder] : [],
      readers: read.includes(item) && !wasRead ? [readers] : [],
    }
  })
  const readersOfWhole = (): readonly Job[] => {
    if (session.way === 'quick' || isSingle) return []
    if (isThorough) return ['review-intent', 'review-code', 'review-words', 'review-proof', 'exercise']
    return [read.length === 0 ? 'review-proof' : 'review-code']
  }
  const whole = readersOfWhole().map((job) => ({
    item: review.item,
    job,
    agent: doerOf(review.agents.filter((one) => one.job === job)),
  }))
  return { rows, whole }
}

/** An item without paths goes out with the job that fits it, so whoever works on it does it. */
const studyOf = (item: string, helpers: readonly Helper[]): Place => ({
  item,
  job: 'research',
  agent: doerOf(helpers.filter((one) => one.item === item)),
})

/**
 * By `guide/planning.md`, whose steps call for these readers: of the design one, or at `thorough` one of the directions
 * before it, two of the draft and two once it is final, and of each specification one. At `thorough` a runner besides
 * lists what the inventory may lack. A reader goes out from its document's item or from one of its own,
 * which has no path.
 */
function rowsOfPlanning({ session, helpers }: Stand, own: readonly PlannedItem[]): readonly Row[] {
  const isThorough = session.way === 'thorough'
  const isOne = ({ paths }: PlannedItem, name: RegExp): boolean => paths.some((path) => name.test(path))
  const isDesign = (item: PlannedItem): boolean =>
    isOne(item, /(?:^|\/)design\//u) && !isOne(item, /(?:^|\/)design\/(?:inventory|requirements)\.md$/u)
  const designs = own.filter(isDesign)
  const stagesOf = (item: PlannedItem): readonly (readonly Job[])[] => {
    if (session.way === 'quick') return []
    if (isOne(item, /(?:^|\/)specs\//u)) return [['read-plan']]
    if (isThorough && isOne(item, /(?:^|\/)design\/inventory\.md$/u)) return [['research']]
    // The design is read as one, in however many documents it stands.
    if (item !== designs.at(-1)) return []
    return isThorough ? [['read-plan'], ['read-plan', 'read-plan'], ['read-plan', 'read-plan']] : [['read-plan']]
  }

  const pathless = own.filter(({ paths }) => paths.length === 0)
  const taken = new Set<Helper>()
  /** The next agent of this job on the document's own item, or else on one without a path, that no other place has. */
  const take = (documents: readonly PlannedItem[], job: Job): Helper | null => {
    const on = (some: readonly PlannedItem[]): Helper | null =>
      doerOf(helpers.filter((one) => one.job === job && !taken.has(one) && some.some(({ id }) => id === one.item)))
    const agent = on(documents) ?? on(pathless)
    if (agent !== null) taken.add(agent)
    return agent
  }
  return own.map((item): Row => {
    const { id } = item
    const agents = helpers.filter((one) => one.item === id)
    const writer: Place = { item: id, job: 'build', agent: doerOf(agents.filter(({ job }) => job === 'build')) }
    const readers = stagesOf(item).map((jobs) =>
      jobs.map((job): Place => ({ item: id, job, agent: take(isDesign(item) ? designs : [item], job) })),
    )
    return { item, build: [pathless.includes(item) ? studyOf(id, helpers) : writer], readers }
  })
}

const allOf = ({ rows, whole }: Places): readonly Place[] => [
  ...rows.flatMap(({ build, readers }) => [...build, ...readers.flat()]),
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
  /**
   * Until the last of these agents and of those at work is done, by those alone whose job was measured, or `null` where
   * none was.
   */
  readonly minutes: number | null
  /** The job of each of these agents whose job nobody has measured yet, so that one can stand here twice. */
  readonly unmeasured: readonly string[]
}

/**
 * How long the session's agents still need, where each goes out as soon as what it waits for is done, or `null` where
 * the session has no item. `now` is in milliseconds.
 */
export function forecastOf(stand: Stand, minutes: ReadonlyMap<string, number>, now: number): Forecast | null {
  const places = placesOf(stand)
  if (places === null) return null
  const all = allOf(places)
  // One that repairs, or runs a proof, is called for by no level, and the session is not done before it.
  const beside = stand.helpers.filter(
    (one) => one.session === stand.session.name && isUnderWay(one) && !all.some(({ agent }) => agent === one),
  )
  const unmeasured: string[] = []
  const measured = new Set<string>()
  const met = new Set<Helper>()
  /** Asked once for each place. One agent can fill two, as a reader that goes out from an item of its own. */
  const left = ({ job: planned, agent }: Pick<Place, 'job' | 'agent'>): number => {
    if (agent !== null && !isUnderWay(agent)) return 0
    const job = agent?.job ?? planned
    const whole = minutes.get(job)
    if (whole === undefined) {
      if (agent === null || !met.has(agent)) unmeasured.push(job)
      if (agent !== null) met.add(agent)
      return 0
    }
    measured.add(job)
    return whole - (agent?.dispatchedAt === undefined ? 0 : minutesFrom(agent.dispatchedAt, now))
  }
  /** Never below 0, since an agent that has worked for longer than its job takes counts as done any moment. */
  const longest = (some: readonly number[]): number => Math.max(0, ...some)

  const rows = new Map(places.rows.map((row) => [row.item.id, row]))
  const ends = new Map<string, number>()
  /** When the item is done. No items wait for each other in a circle, since `plan` refuses one. */
  const endOf = (row: Row): number => {
    const known = ends.get(row.item.id)
    if (known !== undefined) return known
    const before = (row.item.after ?? []).flatMap((id) => rows.get(id) ?? [])
    const readers = row.readers.reduce((sum, stage) => sum + longest(stage.map(left)), 0)
    const end = longest(before.map(endOf)) + longest(row.build.map(left)) + readers
    ends.set(row.item.id, end)
    return end
  }
  const called = longest(places.rows.map(endOf)) + longest(places.whole.map(left))
  const end = longest([called, ...beside.map((agent) => left({ job: 'fix', agent }))])
  return {
    toCome: all.filter(isMissing).map(({ job }) => job),
    isDone: beside.length === 0 && all.every(({ agent }) => agent !== null && !isUnderWay(agent)),
    minutes: measured.size > 0 ? end : null,
    unmeasured,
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
