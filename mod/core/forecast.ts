// When a session will be done, which agents it still takes and what they take of the week, from measured figures alone.
import { goesIntoGit } from './declared.ts'
import { type Job, jobs, typeOf } from './jobs.ts'
import { lineOf } from './order.ts'
import { isOneOfOnePart, isStage, isUsedAlone, partsOf, planReaders, type ReaderPlan, type ReadersAsked } from './readers.ts'
import { hasNothingLeft, isOfSession } from './ready.ts'
import type { Helper, LogLine, Plan, PlannedItem, PlannedSession, Session, SessionStage, Stage, Work } from './records.ts'
import { isCheckName } from './simple.ts'

/** An agent the level of a session calls for. */
export interface CalledFor {
  /** The id of its item, or `null` for a reader of the whole while its stage has none. */
  readonly item: string | null
  readonly job: Job
}

/** What `toCome` and `forecastOf` look at. `helpers` are the records of all agents of the work. */
export interface Stand {
  readonly kind: Work['kind']
  readonly plan: Plan | null
  readonly session: Pick<Session, 'name' | 'way' | 'branch' | 'stages'>
  readonly helpers: readonly Helper[]
  /**
   * Where the session ends with a reading of the whole work once more, whether proofs of earlier sessions are run again
   * before it. Whoever does not look leaves its agents out.
   */
  readonly final?: { readonly hasProofs: boolean } | null
  /**
   * The stages over all of the session whose readers did not have each part, as `findOutdated` gives them, so that others read
   * and try it out anew. Whoever does not look counts each stage as it was ordered.
   */
  readonly outdated?: readonly SessionStage[]
  /** Whether a finding is open that somebody still has to mend. Whoever does not look forecasts none of its repair. */
  readonly hasFindings?: boolean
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
  readonly follow: readonly Follow[]
}

/**
 * What a reading of what was built brings behind it while no order stands for that yet, one after the other: the repair,
 * the second look of whoever found the fault, and at `thorough`, behind the reading of the whole, that somebody tries the
 * repaired part out again. So says "How a finding is taken up" in `guide/review.md`, and each recorded reading of a whole work
 * brought it. Of one part whoever tried it out uses it once more as they look at the repair, so that look is the second try.
 */
type Follow = 'repair' | 'look' | 'retry'

interface Places {
  /** Whoever goes out before any item begins. */
  readonly first: readonly Place[]
  readonly rows: readonly Row[]
  /** Those who take the result as a whole, once every item is done. */
  readonly whole: readonly Place[]
  /** Those who read the whole work once more beside them, each list behind the one before it. */
  readonly final: readonly (readonly Place[])[]
  /** What all of these readers bring behind them. */
  readonly follow: readonly Follow[]
}

const isLater = ({ agent }: Place): boolean => (agent?.rounds ?? 1) > 1
/** Whether one of these readers has looked at a repair, or does so now. */
const hasLooked = (readers: readonly Place[]): boolean => readers.some(isLater)
const isReading = (readers: readonly Place[]): boolean => readers.some(({ agent }) => agent === null || isUnderWay(agent))
const sentAt = ({ agent }: Pick<Place, 'agent'>): number => Date.parse(agent?.dispatchedAt ?? '') || 0

/**
 * The changed lines of an item that is not built yet, by which the readers of a large work are counted before `review` has
 * written their orders. Three measured works took 683, 594 and 413 for each agent that wrote.
 */
const linesOfItem = 600

/** The jobs of which one reader has one, by what changed, which the plan's paths only foretell. */
const oneOf: readonly string[] = ['review-code', 'review-words', 'review-proof']

/** Whether an agent's record reads `dispatched` or `running`, as one that was not seen to end. */
export const isUnderWay = ({ state }: Helper): boolean => state === 'dispatched' || state === 'running'

/** Who does a task: an agent at work on it, or else one that reported. One that ended without a report does not. */
const doerOf = (agents: readonly Helper[]): Helper | null =>
  agents.find(isUnderWay) ?? agents.find(({ report }) => report !== null) ?? null

/** The job of the agent an order of this item's is for, by the name `nextName` gave it, or `null`. */
export const jobOf = (item: string, name: string): Job | null =>
  jobs.find((one) => name.replace(/-\d+$/, '') === `${item}-${one.toUpperCase()}`) ?? null

/** The agents this session's level calls for, or `null` where the session has no item. */
function placesOf(stand: Stand): Places | null {
  const { plan, session } = stand
  if (plan === null) return null
  const { name } = session
  const parts = partsOf(plan, stand.kind).filter((item) => isOfSession(plan, item, name))
  const own = parts.filter((item) => !hasNothingLeft(item, plan, [name]))
  if (own.length === 0) return parts.length > 0 ? { first: [], rows: [], whole: [], final: [], follow: [] } : null
  // The kind of a work is `plan` for as long as its one session only plans, as `isPlanning` has it.
  if (stand.kind === 'plan') return { first: [], rows: rowsOfPlanning(stand, own), whole: [], final: [], follow: [] }
  return placesOfBuilding(stand, plan, own)
}

/** The item in the order of whoever reads the requirements of a session, which stands in no plan. */
export const requirementsItem = (session: string): string => `${session}-REQUIREMENTS`

/** The items of the plan whose document this session's specification is, given up or not. One written as the session began has none. */
export function itemsOfSpecification({ sessions, items = [] }: Plan, session: string): readonly PlannedItem[] {
  const path = sessions.find(({ name }) => name === session)?.specification ?? null
  return path === null ? [] : items.filter(({ paths }) => paths.some((one) => one === path || one.endsWith(`/${path}`)))
}

/**
 * Who reads the specification that the coordinator wrote as the session began, by the order of `plan-show`, until the first
 * part is under way. One that a plan session made was read there.
 */
function readersOfSpecification({ session: { name, way }, helpers }: Stand, plan: Plan, own: readonly PlannedItem[]): readonly Place[] {
  const isWritten = plan.sessions.some((one) => one.name === name && one.specification !== null)
  if (way !== 'thorough' || !isWritten || itemsOfSpecification(plan, name).length > 0) return []
  const mine = helpers.filter(({ session }) => session === name)
  if (own.some(({ landed }) => landed !== undefined) || mine.some(({ job }) => job === 'build')) return []
  return [{ item: null, job: 'read-plan', agent: doerOf(mine.filter(({ item }) => item === requirementsItem(name))) }]
}

/**
 * The plan does not say which change the coordinator makes itself, so an item counts an agent that builds it until it has
 * landed without one. In a review of something that exists nothing is built. How many lines change, and whether a path is
 * one the project declares for its data, is not known here, so only the plan's own mark gives an item a second reader.
 */
function placesOfBuilding(stand: Stand, plan: Plan, own: readonly PlannedItem[]): Places {
  const { kind, session, helpers, final, hasFindings = false, outdated = [] } = stand
  const isBuilt = kind !== 'review'
  const isCommitted = (item: PlannedItem): boolean => !isBuilt || (kind === 'build' && session.branch !== null && goesIntoGit(item))
  const committed = own.filter(isCommitted)
  const isInCommit = committed.length > 0
  const isOnePart = own.some((item) => isOneOfOnePart(plan, item, kind))
  const asked = {
    ...{ way: session.way, kind, items: isInCommit ? committed : own, item: null, isInCommit, isOnePart },
    ...{ changed: [], outside: [], changedLines: 0, isHighByPath: false, hasRemote: false, left: [] },
  } satisfies Partial<ReadersAsked>
  const taken = new Set<Helper>()
  /** Each agent fills one place, since several of one stage can have the same job. */
  const placeOf = (item: string | null, job: Job, agents: readonly Helper[], jobs: readonly string[] = [job]): Place => {
    const agent = doerOf(agents.filter((one) => jobs.includes(one.job ?? '') && !taken.has(one)))
    if (agent !== null) taken.add(agent)
    return { item, job, agent }
  }
  const placesFor = (item: string | null, agents: readonly Helper[], orders: readonly ReaderPlan[]): readonly Place[] => {
    const own = orders.map(({ job }) => job).filter((job) => oneOf.includes(job))
    // Where another of them goes out beside it, `review-proof` is no stand-in.
    const isAlone = new Set(own).size === 1
    const others = oneOf.filter((job) => !(own as readonly string[]).includes(job))
    const jobsFor = (job: Job): readonly string[] =>
      oneOf.includes(job) && (isAlone || job !== 'review-proof') ? [job, ...others] : [job]
    return orders.map(({ job }) => placeOf(item, job, agents, jobsFor(job)))
  }

  // Orders about no single item go on the item of their stage, and before `review` wrote any there is none.
  const singles = new Set((plan.items ?? []).filter((one) => !isStage(one) || one.stage === 'slice').map(({ id }) => id))
  const line = helpers.map(({ name, succeeds = null }) => ({ name, succeeds }))
  /** The item of the newest such stage, with a place for each order it holds, whoever took that agent's work up. */
  const standingAt = (stage: Stage, isOn: (item: string) => boolean): { item: string; places: readonly Place[]; isOutdated: boolean } | null => {
    const standing = session.stages?.findLast((one) => one.stage === stage && isOn(one.item))
    if (standing === undefined) return null
    const { item, readers } = standing
    const places = readers.flatMap((name): readonly Place[] => {
      const job = jobOf(item, name)
      if (job === null) return []
      const agent = doerOf(helpers.filter((one) => lineOf(line, one.name).includes(name)))
      if (agent !== null) taken.add(agent)
      return [{ item, job, agent }]
    })
    return { item, places, isOutdated: outdated.includes(standing) }
  }
  /** What the orders of a stage say once it has any, and before that whom its level calls for. */
  const readersAt = (stage: Stage, id: string, agents: readonly Helper[], orders: readonly ReaderPlan[]): readonly Place[] => {
    const places = orders.length === 0 ? [] : (standingAt(stage, (one) => one === id)?.places ?? [])
    return places.length > 0 ? places : placesFor(id, agents, orders)
  }

  const rows = own.map((item): Row => {
    const { id, paths, landed } = item
    const agents = helpers.filter((one) => one.item === id)
    const alone = { ...asked, item, isInCommit: isCommitted(item), isOnePart: isOneOfOnePart(plan, item, kind) }
    const isUsed = isUsedAlone({ ...alone, stage: 'exercise' })
    const readers = [
      ...readersAt('slice', id, agents, planReaders({ ...alone, stage: 'slice' })),
      ...readersAt('exercise', id, agents, isUsed ? planReaders({ ...alone, stage: 'exercise' }) : []),
    ]
    // A writer's work that was read before it landed counts as it stands, also once the level is raised. The coordinator's
    // own change is recorded first and read then.
    const isWritten = agents.some(({ job }) => job === 'build' || job === 'fix')
    const isReported = agents.some(({ job, report }) => oneOf.includes(job ?? '') && report !== null)
    const wasRead = landed !== undefined && isWritten && isReported
    const builder = paths.length > 0 ? placeOf(id, 'build', agents) : studyOf(id, helpers)
    // What is open once a part of several has landed is mended behind the reading of the whole.
    const isSettled = !isReading(readers) && (!hasFindings || (landed !== undefined && !alone.isOnePart))
    const isOver = !isBuilt || wasRead || readers.length === 0 || hasLooked(readers) || isSettled
    return {
      item,
      build: isBuilt && landed === undefined ? [builder] : [],
      readers: readers.length > 0 && !wasRead ? [readers] : [],
      follow: isOver ? [] : isLater(builder) ? ['look'] : ['repair', 'look'],
    }
  })

  const finals = new Set((plan.items ?? []).filter(({ stage }) => stage === 'final').map(({ id }) => id))
  const ofSession = helpers.filter((one) => one.session === session.name && !singles.has(one.item ?? ''))
  const ofWhole = ofSession.filter((one) => !finals.has(one.item ?? ''))
  const placesAt = (stage: Stage): readonly Place[] => {
    // Each item stands for the files it will change.
    const ids = asked.items.map(({ id }) => id)
    const sizes = { pathsOf: new Map(ids.map((id) => [id, [id]])), linesOf: new Map(ids.map((id) => [id, linesOfItem])) }
    const orders = planReaders({ ...asked, ...sizes, stage })
    const standing = standingAt(stage, (one) => !singles.has(one))
    if (standing?.isOutdated === true) return placesFor(null, [], orders)
    const holdsIntent = (some: readonly { readonly job: Job }[]): boolean => some.some(({ job }) => job === 'review-intent')
    // What was read before the level was raised is read anew.
    const isLow = standing !== null && holdsIntent(orders) && !holdsIntent(standing.places)
    if (standing !== null && standing.places.length > 0 && !isLow) return standing.places
    return placesFor(standing?.item ?? null, ofWhole, orders)
  }
  /** One who runs the proofs of earlier sessions again, where there are any, and the two readers of the whole request. */
  const lastPlaces = (hasProofs: boolean): readonly (readonly Place[])[] => {
    const standing = standingAt('final', () => true)
    const isOutdated = standing?.isOutdated === true
    const agents = isOutdated ? [] : ofSession.filter((one) => finals.has(one.item ?? ''))
    const ordered = isOutdated ? [] : (standing?.places ?? [])
    const readers = ordered.length > 0 ? ordered : (['review-intent', 'review-intent'] as const).map((job) => placeOf(null, job, agents))
    return [...(hasProofs ? [[placeOf(null, 'proof', agents)]] : []), readers]
  }
  const whole = [...placesAt('whole'), ...placesAt('exercise')]
  const last = final == null ? [] : lastPlaces(final.hasProofs)
  // Whoever tries one part out again gets an order of its own, behind the one over the whole.
  const stages = session.stages ?? []
  const tried = stages.slice(stages.findIndex((one) => one.stage === 'whole') + 1)
  const isTried = tried.length < stages.length && tried.some((one) => one.stage === 'exercise' && singles.has(one.item))
  const fixes = helpers.filter((one) => one.session === session.name && one.job === 'fix' && (isUnderWay(one) || one.report !== null))
  const follow = isBuilt ? followOf([...whole, ...last.flat()], fixes, { hasFindings, isTried: isTried || session.way !== 'thorough' }) : []
  return { first: kind === 'build' ? readersOfSpecification(stand, plan, own) : [], rows, whole, final: last, follow }
}

/** What follows the readers of the whole. `fixes` are the agents of the session that repair what has landed. */
function followOf(
  readers: readonly Place[],
  fixes: readonly Helper[],
  { hasFindings, isTried }: { readonly hasFindings: boolean; readonly isTried: boolean },
): readonly Follow[] {
  const begun = Math.min(...readers.flatMap((one) => (one.agent === null ? [] : [sentAt(one)])))
  const own = fixes.filter((agent) => hasLooked(readers) || sentAt({ agent }) > begun)
  const lastLook = Math.max(...readers.filter(isLater).map(sentAt))
  const isMended = own.length > 0 || hasLooked(readers)
  const isToMend = !isMended && (isReading(readers) || (readers.length > 0 && hasFindings))
  const isToLook = isToMend || own.some((agent) => isUnderWay(agent) || sentAt({ agent }) > lastLook)
  const isToTry = !isTried && (isToMend || isMended) && readers.some(({ job }) => job === 'exercise')
  return [...(isToMend ? (['repair'] as const) : []), ...(isToLook ? (['look'] as const) : []), ...(isToTry ? (['retry'] as const) : [])]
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
    return { item, build: [pathless.includes(item) ? studyOf(id, helpers) : writer], readers, follow: [] }
  })
}

const allOf = ({ first, rows, whole, final }: Places): readonly Place[] => [
  ...first,
  ...rows.flatMap(({ build, readers }) => [...build, ...readers.flat()]),
  ...whole,
  ...final.flat(),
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

/** A round of more minutes than these holds a night in which the computer slept. The longest on record took 252. */
export const longestRound = 300

/**
 * The minutes an agent of each job takes: the mean from its start to its report over the agents of this session, or,
 * where none of that job has reported in it, over those of the sessions before. Only a first round counts, since a later
 * one is a repair, which is shorter. A round with a night in it measures nothing, unless its job has no other.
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
      const real = all.filter(({ minutes }) => minutes <= longestRound)
      const here = real.filter(({ isHere }) => isHere)
      const counted = here.length > 0 ? here : real
      return [job, counted.length === 0 ? longestRound : mean(counted.map(({ minutes }) => minutes))]
    }),
  )
}

const mean = (some: readonly number[]): number => some.reduce((sum, one) => sum + one, 0) / some.length
const minutesFrom = (at: string, to: number): number => (to - Date.parse(at)) / 60_000

export interface Forecast {
  /** The jobs of the agents to come. */
  readonly toCome: readonly Job[]
  /** Whether none of them is left, none is at work and nothing is to be repaired. */
  readonly isDone: boolean
  /** Whether nobody is at work or planned but behind a repair that is certain to come. */
  readonly isRepairLeft: boolean
  /** Whether a reading to come, or one that found something, can bring a repair. A review and the level `quick` plan none. */
  readonly canBringRepairs: boolean
  /** Until the last of these agents, of those at work and of what follows them is done, or `null` where nothing was measured. */
  readonly minutes: number | null
  /** The job of each of these agents that goes by the time of similar ones, so that one can stand here twice. */
  readonly guessed: readonly string[]
  /** The same of those that not even such a time covers. */
  readonly unmeasured: readonly string[]
}

/** How many agents Claude Code runs at once where the person set no number: https://code.claude.com/docs/en/env-vars */
export const mostAtOnce = 64

/** What a later round, which is a repair or a second look, takes of a first one: 0.3 to 0.7 over two recorded sessions. */
const ofFirst = 0.5

/**
 * What a job nobody has measured is likely to take: a repair half of a build, and any other job the mean of those of its
 * type, which work with the same tools. Where none of these was measured either, all jobs stand in. A build goes by no
 * other job, since how long it takes lies in what is to be built.
 */
function guessOf(job: string, minutes: ReadonlyMap<string, number>): number | null {
  if (job === 'build' || minutes.size === 0) return null
  const all = [...minutes.values()]
  if (job === 'fix') return ofFirst * (minutes.get('build') ?? mean(all))
  const type = (one: string): string | null => (isJob(one) ? typeOf(one) : null)
  const alike = [...minutes].flatMap(([one, its]) => (type(one) === type(job) ? [its] : []))
  return mean(alike.length > 0 ? alike : all)
}
const isJob = (name: string): name is Job => (jobs as readonly string[]).includes(name)

/**
 * How long the session's agents still need, where each goes out as soon as what it waits for is done and a place among those
 * that run at once is free, or `null` where the session has no item. `now` is in milliseconds.
 */
export function forecastOf(stand: Stand, minutes: ReadonlyMap<string, number>, now: number, atOnce = mostAtOnce): Forecast | null {
  const places = placesOf(stand)
  if (places === null) return null
  const all = allOf(places)
  // One that repairs, or runs a proof, is called for by no level, and the session is not done before it.
  const beside = stand.helpers.filter(
    (one) => one.session === stand.session.name && isUnderWay(one) && !all.some(({ agent }) => agent === one),
  )
  const unmeasured: string[] = []
  const guessed: string[] = []
  const minutesOf = (job: string): number | null => minutes.get(job) ?? guessOf(job, minutes)
  const met = new Set<Helper>()
  /** Asked once for each place. One agent can fill two, as a reader that goes out from an item of its own. */
  const left = ({ job: planned, agent }: Pick<Place, 'job' | 'agent'>): number => {
    if (agent !== null && !isUnderWay(agent)) return 0
    const job = agent?.job ?? planned
    const whole = minutesOf(job)
    if (!minutes.has(job) && (agent === null || !met.has(agent))) (whole === null ? unmeasured : guessed).push(job)
    if (agent !== null) met.add(agent)
    if (whole === null) return 0
    const its = (agent?.rounds ?? 1) > 1 ? whole * ofFirst : whole
    return its - (agent?.dispatchedAt === undefined ? 0 : minutesFrom(agent.dispatchedAt, now))
  }
  /** Never below 0, since an agent that has worked for longer than its job takes counts as done any moment. */
  const longest = (some: readonly number[]): number => Math.max(0, ...some)

  const lookOf = (readers: readonly Pick<Place, 'job'>[]): number => ofFirst * longest(readers.map(({ job }) => minutesOf(job) ?? 0))
  const minutesBehind = (follow: readonly Follow[], readers: readonly Place[]): number => {
    const each = { repair: minutesOf('fix') ?? 0, look: lookOf(readers), retry: minutesOf('exercise') ?? 0 }
    return follow.reduce((sum, one) => sum + each[one], 0)
  }

  const rows = new Map(places.rows.map((row) => [row.item.id, row]))
  const ends = new Map<string, number>()
  /** What the agents of all items take one after the other. */
  let inTurn = 0
  const longestOf = (some: readonly Place[]): number => {
    const all = some.map(left)
    inTurn += all.reduce((sum, its) => sum + Math.max(0, its), 0)
    return longest(all)
  }
  /** When the item is done. No items wait for each other in a circle, since `plan` refuses one. */
  const endOf = (row: Row): number => {
    const known = ends.get(row.item.id)
    if (known !== undefined) return known
    const before = (row.item.after ?? []).flatMap((id) => rows.get(id) ?? [])
    const readers = row.readers.reduce((sum, stage) => sum + longestOf(stage), 0)
    const behind = minutesBehind(row.follow, row.readers.flat())
    inTurn += behind
    const end = longest(before.map(endOf)) + longestOf(row.build) + readers + behind
    ends.set(row.item.id, end)
    return end
  }
  const final = places.final.reduce((sum, stage) => sum + longest(stage.map(left)), 0)
  const chain = longest(places.rows.map(endOf))
  const called = longest(places.first.map(left)) + Math.max(chain, inTurn / atOnce) + longest([...places.whole.map(left), final])
  // Whoever repairs is read again too, but at the level that sends no reader, where that is not counted behind the whole.
  const isRead = stand.session.way !== 'quick' && !places.follow.includes('look')
  const lookAt = ({ job }: Helper): number => (job === 'fix' && isRead ? lookOf([{ job: 'review-code' }]) : 0)
  const repaired = longest(beside.map((agent) => left({ job: 'fix', agent }) + lookAt(agent)))
  const end = Math.max(called, repaired) + minutesBehind(places.follow, [...places.whole, ...places.final.flat()])
  // Behind a repair, or once a finding is open, what follows is certain. Behind a reading alone it is only likely.
  const isSure = ({ follow }: Pick<Row, 'follow'>): boolean => follow.length > 0 && (follow[0] !== 'repair' || stand.hasFindings === true)
  // A finding on one part says nothing of what whoever has still to read the whole will find.
  const isWholeSure = isSure(places) && (places.follow[0] !== 'repair' || !isReading([...places.whole, ...places.final.flat()]))
  const isIdle = beside.length === 0 && all.every(({ agent }) => agent !== null && !isUnderWay(agent))
  const isRepairLeft = isIdle && [places, ...places.rows].some(isSure)
  return {
    toCome: [...all.filter(isMissing).map(({ job }) => job), ...(isWholeSure && places.follow.includes('retry') ? (['exercise'] as const) : [])],
    isDone: isIdle && !isRepairLeft,
    isRepairLeft,
    canBringRepairs: [places, ...places.rows].some(({ follow }) => follow.length > 0),
    minutes: minutes.size > 0 ? end : null,
    ...{ guessed, unmeasured },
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
export function readingsIn(lines: readonly LogLine[], session: string, when: 'start' | 'end'): WeekLine | null {
  for (const line of lines) {
    const { kind, at, percent, resetsAt, agents } = line
    if (kind !== 'usage' || line.session !== session || line.when !== when) continue
    if (typeof percent !== 'number' || typeof agents !== 'number') continue
    return { at, percent, agents, resetsAt: typeof resetsAt === 'string' ? resetsAt : null }
  }
  return null
}

/**
 * The points for each agent between two readings, or `null` where they say nothing of these agents. Claude Code gives whole
 * percents, so a difference of one can stand for nearly nothing: two agents that took 0.03 points were once told as 0.5 each.
 */
function pointsBetween(start: Reading, end: Reading, agents: number): number | null {
  const isOneWeek = start.resetsAt !== null && start.resetsAt === end.resetsAt
  return isOneWeek && end.percent - start.percent > 1 && agents > 0 ? (end.percent - start.percent) / agents : null
}

/**
 * The line of the start of a session that can measure its agents. One in which somebody checked a work without a plan cannot:
 * the conversation built it, and all that the session took would count as that one agent's.
 */
const startIn = (lines: readonly LogLine[], session: string): WeekLine | null =>
  lines.some((line) => line.session === session && typeof line.agent === 'string' && isCheckName(line.agent))
    ? null
    : readingsIn(lines, session, 'start')

/** The points for each agent of every such session with both lines, the oldest first. */
function measuredPoints(lines: readonly LogLine[]): readonly number[] {
  return [...new Set(lines.map(({ session }) => session))].flatMap((session) => {
    const start = startIn(lines, session)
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
  const start = startIn(lines, session)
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
