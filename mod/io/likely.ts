// What the likely end is reckoned from, the work's earlier sessions among it, and what the log keeps of what was told.
import type { EngineInterface } from 'claude-code'
import { toMend } from '../core/covered.ts'
import { type AskedPoint, askedPoints } from '../core/due.ts'
import { type Forecast, forecastOf, minutesByJob, mostAtOnce, pointsForEach } from '../core/forecast.ts'
import { findOpenSession } from '../core/holder.ts'
import { onlyPlanned } from '../core/names.ts'
import {
  asTold,
  endIn,
  factorsOf,
  fullIn,
  hasPaused,
  inTheirRounds,
  isDue,
  isSameStop,
  isTooMuch,
  leftIn,
  type Likely,
  likelyOf,
  linesIn,
  type Move,
  moveOf,
  type Parts,
  partsIn,
  type PauseStand,
  pauseOf,
  type SaidEnd,
  saidIn,
  type WeekNeed,
  withoutTakenBack,
} from '../core/likely.ts'
import type { LastWork } from '../../types/index.d.ts'
import { agentsFolder, ledgerFolder, logFolder, planFile, rulingsFile, workFile, workFolder } from '../core/paths.ts'
import {
  asHelper,
  asLedgerLine,
  asLogLine,
  asPlan,
  asRuling,
  asWork,
  type Helper,
  type LedgerEntry,
  type LogFields,
  type LogLine,
  openEntries,
  type Plan,
  type Ruling,
  type Session,
  type Work,
} from '../core/records.ts'
import { timeAt } from '../core/time.ts'
import type { Gathered, Scope, Unreadable } from '../core/types.ts'
import { findOutdated } from '../ops/end-review.ts'
import { look, readHeld } from './holder.ts'
import { finalOf } from './last-reading.ts'
import { logLine } from './log.ts'
import { readEntries, readJson, readLines } from './store.ts'
import { readStand } from './week-held.ts'
import { findAllWorks } from './works.ts'

/** What the work's folder holds, read once for one answer. */
export interface Records {
  readonly work: Work
  readonly plan: Plan | null
  readonly helpers: readonly Helper[]
  readonly lines: readonly LogLine[]
  readonly ledger: readonly LedgerEntry[]
  /** The open questions to the person that a part waits for. Left out, none is named. */
  readonly asked?: readonly AskedPoint[]
  /** Whether a finding is open that `end` would have mended first. Left out, none is. */
  readonly hasFindings?: boolean
  /** Every ruling of the work. Left out where a part of them could not be read, and each approval of drafts counts then. */
  readonly rulings?: readonly Ruling[] | undefined
}

/** The rulings as `Records` takes them. */
export const wholeRulings = ({ items, unreadable }: Gathered<Ruling>): readonly Ruling[] | undefined =>
  unreadable.some(({ line }) => line === null) ? undefined : items

/** The records of the work that stands in the folder, whichever conversation holds it. */
export async function readRecords(
  $: EngineInterface,
  scope: Scope,
): Promise<
  | { readonly kind: 'read'; readonly records: Records }
  /** `ended` is the folder's last work, where that is over. */
  | { readonly kind: 'noWork'; readonly ended: Work | null }
  | { readonly kind: 'unreadable'; readonly files: readonly Unreadable[] }
> {
  const held = await readHeld($, scope)
  if (held.kind === 'unreadable') return { kind: 'unreadable', files: [held.file] }
  if (held.kind === 'missing') return { kind: 'noWork', ended: null }
  const folder = workFolder(scope.place.roots, held.value.work)
  const [work, plan, agents, log, ledger, rulings] = await Promise.all([
    readJson($, workFile(folder), asWork),
    readJson($, planFile(folder), asPlan),
    readEntries($, agentsFolder(folder), asHelper),
    readLines($, logFolder(folder), asLogLine),
    readLines($, ledgerFolder(folder), asLedgerLine),
    readLines($, rulingsFile(folder), asRuling),
  ])
  // A figure from half of the records would be a wrong one.
  const unread = [work, plan].flatMap((one) => (one.kind === 'unreadable' ? [one.file] : []))
  const files = [...unread, ...agents.unreadable, ...log.unreadable, ...ledger.unreadable]
  if (files.length > 0) return { kind: 'unreadable', files }
  if (work.kind !== 'found') return { kind: 'noWork', ended: null }
  if (work.value.end !== null) return { kind: 'noWork', ended: work.value }
  const helpers = agents.items.map(({ value }) => value)
  const entries = openEntries(ledger.items)
  const session = findOpenSession(work.value)
  const known = { work: work.value, helpers, log: log.items, ledger: ledger.items, entries }
  return {
    kind: 'read',
    records: {
      work: work.value,
      plan: plan.kind === 'found' ? plan.value : null,
      helpers,
      lines: log.items,
      ledger: entries,
      asked: askedPoints(ledger.items),
      hasFindings: session !== null && toMend({ ...known, session, plan: plan.kind === 'found' ? plan.value : {} }).length > 0,
      rulings: wholeRulings(rulings),
    },
  }
}

/** What is left of the open session, as far as it can be told. */
export interface Outlook {
  readonly session: Session
  readonly now: number
  readonly forecast: Forecast
  /** The minutes one agent of each measured job takes. */
  readonly minutes: ReadonlyMap<string, number>
  readonly parts: Parts
  /** `null` where nothing measured says one. */
  readonly likely: Likely | null
  /** The moment every answer names it by, or `null` where no likely time is known. */
  readonly end: string | null
  /** Whether an earlier session, another work or this one's first agents gave a figure to go by. */
  readonly hasFigures: boolean
  readonly isStopped: boolean
  /** Whether the person's stop or the week holds something back. */
  readonly isHeld: boolean
  /** Whether the person has heard that no further agent is planned, and nothing was planned or told since. */
  readonly isLeftHeard: boolean
  /** Whether the person has heard what the session takes of the week, or that nobody can say. */
  readonly isWeekHeard: boolean
  /**
   * The end last told in this session, and how this one differs from it. One told with a pause at the weekly stop named no
   * moment behind it, so once that pause has been it counts as taken back.
   */
  readonly said: SaidEnd | null
  readonly move: Move
  /** The pause at the weekly stop, from which every place that names the end takes its words. */
  readonly pause: PauseStand & { readonly resetsAt: string | null }
  /** That the work takes the week past the stop, or `null` where it fits or that is not known. */
  readonly tooMuch: {
    readonly need: WeekNeed
    readonly points: number
    /** Whether the work then goes on by itself, as the person set it and as the time of the reset lets it. */
    readonly goesOn: boolean
    /** Whether several parts are still to begin, of which the person can say what comes first. At 100 nothing can. */
    readonly canAsk: boolean
    /** Whether the person has heard it, and was asked where they can be. */
    readonly wasTold: boolean
  } | null
}

/** The points of the week measured for each agent. */
export interface WeekRate {
  readonly points: number
  /** Whether an earlier work of the project measured them, since this one has not yet. */
  readonly isOfOtherWork: boolean
}

/**
 * What an agent takes of the week, as this work measured it, or else the newest of the project's that did. A session that
 * ran over the week's new beginning measures nothing, and neither does one of a work without a plan. The weekly stop itself
 * goes by this work alone.
 */
export async function readRate($: EngineInterface, scope: Scope, { work, lines }: Pick<Records, 'work' | 'lines'>): Promise<WeekRate | null> {
  const own = pointsForEach(lines)
  const points = own ?? (await readLastWork($, scope, work)).points
  return points === null ? null : { points, isOfOtherWork: own === null }
}

/** How many agents Claude Code runs at once, as the person set it. */
export async function readAtOnce($: EngineInterface): Promise<number> {
  return Number(await $.env.get('CLAUDE_CODE_MAX_CONCURRENT_SUBAGENTS')) || mostAtOnce
}

/** `null` where the session has no item. */
export async function readOutlook(
  $: EngineInterface,
  scope: Scope,
  { work, plan, helpers, lines, ledger, asked = [], hasFindings = false, rulings }: Records,
  session: Session,
): Promise<Outlook | null> {
  const now = await $.clock.now()
  const final = await finalOf($, scope, { work, session, plan })
  const outdated = await findOutdated($, scope, { work, session, plan, helpers, log: lines })
  const known = { kind: work.kind, plan, session, helpers, final, hasFindings, outdated }
  const parts = partsIn(known, asked, rulings)
  const earlier = work.sessions.filter(({ name }) => name !== session.name)
  const ownFactors = factorsOf(earlier, helpers, lines)
  const ownMinutes = minutesByJob(helpers, lines, session.name)
  const atOnce = await readAtOnce($)
  const toCount = withoutTakenBack(inTheirRounds(helpers, lines), plan, rulings)
  const forecastBy = (some: ReadonlyMap<string, number>) => forecastOf({ ...known, helpers: toCount }, some, now, atOnce)
  const own = forecastBy(ownMinutes)
  if (own === null || parts === null) return null
  const last = ownFactors !== null && own.guessed.length + own.unmeasured.length === 0 ? null : await readLastWork($, scope, work)
  const factors = ownFactors ?? last?.factors ?? null
  const minutes = new Map([...Object.entries(last?.minutes ?? {}), ...ownMinutes])
  const forecast = forecastBy(minutes) ?? own
  const { toCome, isDone, guessed, unmeasured } = forecast
  const stand = await readStand($, scope)
  // The level calls for no repair, so one that a stop holds back is found in the ledger alone.
  const isWaiting = ledger.some(
    ({ kind, trigger = '' }) => (kind === 'dispatch' || kind === 'message') && ['go-on', 'reset', 'slot'].includes(trigger),
  )
  const isStopped = session.stoppedAt !== null
  const isHeld = (toCome.length > 0 || isWaiting) && (isStopped || stand?.isHeld === true)
  // One that counted before anything was measured leaves no factor, so its minutes alone can be what the time comes from.
  const isLess = guessed.length + unmeasured.length < own.guessed.length + own.unmeasured.length
  const isOfOtherWork = ownFactors === null && factors !== null && (factors.minutes !== null || isLess)
  const told = saidIn(lines, session.name).at(-1) ?? null
  const lastFull = fullIn(lines, session.name)
  const hasExtra = session.mayUseCredits === true
  const isOver = told !== null && hasPaused(told, stand === null ? null : { ...stand, hasExtra }, lastFull, now)
  const said = isOver ? { ...told, isLeast: true, as: told.as.filter((way) => way !== 'paused') } : told
  const least = forecast.minutes ?? 0
  const wasNamed = !isHeld && !isDone && said !== null && !said.isLeast
  const stands = wasNamed && !isDue(said, now, least)
  // A time that still lies ahead is told again where the level calls for readers of whom none has reported yet, and where
  // the plan has grown so far that a first one would wait for more parts to land.
  const begun = stands ? { ...parts, isBegun: true } : parts
  const isPlanned = earlier.some((one) => onlyPlanned(work, one))
  const reckoned = likelyOf({ forecast, parts: begun, factors, isOfOtherWork, isPlanned, session: session.name, helpers, lines, stands })
  const rate = await readRate($, scope, { work, lines })
  // Once all is done there is no end to name. Nor is there one where a job has no time and no like: a time told before goes at
  // once then, since it did not count that one.
  const isKnown = reckoned !== null && !isDone && unmeasured.length === 0
  // Only the raised level left it without a reader, so what was told rests on this session, and nothing bears out an earlier end.
  const isRaised = factors === null && !parts.isBegun
  const moved = isKnown ? moveOf(reckoned, said, now, least, parts.isBegun || isRaised) : null
  const move = moved === null ? (wasNamed ? 'gone' : 'same') : isRaised && moved === 'earlier' ? 'same' : moved
  // What a stop holds is told from its end on, and as no moment.
  const { likely, end } = isKnown ? asTold(reckoned, isHeld ? null : said, move, now) : { likely: null, end: null }
  const outlook = {
    ...{ session, now, forecast, minutes, parts, likely, end, hasFigures: factors !== null || parts.isBegun, isStopped, isHeld },
    ...{ said, move, isLeftHeard: (leftIn(lines, session.name) ?? -1) >= parts.planned },
    isWeekHeard: said?.as.includes('week') === true || linesIn(lines, session.name, 'counted').length > 0,
  }
  const resetsAt = stand?.resetsAt ?? null
  if (likely === null || isHeld || rate === null || stand === null) return { ...outlook, tooMuch: null, pause: { ...pauseOf(said, null, null), resetsAt } }
  const { points } = rate
  // By the moment that is told, so that the next answer, which goes by that one, finds the same.
  const ends = end === null ? now + endIn(likely) * 60_000 : Date.parse(end)
  const need: WeekNeed = {
    share: stand.share,
    stop: stand.stop,
    need: (likely.agents.likely ?? likely.agents.from) * points,
    within: resetsAt === null || Date.parse(resetsAt) >= ends ? 1 : (Date.parse(resetsAt) - now) / (ends - now),
    hasExtra,
  }
  const most = likely.agents.to
  const pause = { ...pauseOf(said, need, most === null ? null : most * points), resetsAt }
  if (!isTooMuch(need)) return { ...outlook, tooMuch: null, pause }
  // It goes on by itself where the reset lies at most a day ahead as the work pauses, which is before the whole need is met.
  const pausesAt = now + ((endIn(likely) * (stand.stop - stand.share)) / need.need) * 60_000
  const goesOn = stand.continueAfterReset && resetsAt !== null && Date.parse(resetsAt) - pausesAt <= 24 * 60 * 60_000
  // With a stop of 100 the person let the work run to the limit already.
  const canAsk = need.stop !== 100 && parts.toBegin >= 2
  // No line stands before they could be asked. What was told of a week that is over says nothing of this one, though the end
  // was told since by an answer that asks nobody.
  const full = fullIn(lines, session.name, resetsAt)
  const isHeard = full === null ? said?.as.includes('paused') === true && !canAsk : isSameStop(full, need) && pause.move !== 'comes'
  return { ...outlook, tooMuch: { need, points, goesOn, canAsk, wasTold: isHeard }, pause }
}

/**
 * What the newest ended work of the project measured, of those that measured a job. One that measured what the open work is
 * about comes before any other, since one the coordinator built itself measures no build. Then comes one of the same kind,
 * and then one that left a factor, which none does after a single agent. Where none left one, the minutes go by a fixed one.
 * The share of the week comes from the newest work that measured one, whatever it is about, since many measure none.
 * The state keeps it, so that the works are looked through once in a conversation. It holds results and no records, since
 * agents of two works can have one name. A work of which a file cannot be read is passed over.
 */
async function readLastWork($: EngineInterface, { place }: Scope, { name: open, kind, workspace }: Work): Promise<LastWork> {
  const key = { plugin: 'orchestra', key: 'reckonedBy' } as const
  const { value: kept = null } = await $.state.get(key)
  // A review that goes on as a build keeps its name.
  const own = { work: open, kind }
  if (kept?.work === open && kept.kind === kind) return kept
  const ended = (await findAllWorks($, place.roots)).items.flatMap((one) =>
    one.workspace === workspace && one.end !== null ? [{ ...one, endedAt: Date.parse(one.end.at) }] : [],
  )
  const isMain = (job: string): boolean => (kind === 'build' ? job === 'build' : kind !== 'review' || job.startsWith('review-'))
  let found: Omit<LastWork, 'points'> = { ...own, factors: null, minutes: {} }
  const logs = new Map<string, Promise<Gathered<LogLine>>>()
  const logOf = (name: string): Promise<Gathered<LogLine>> => {
    const log = logs.get(name) ?? readLines($, logFolder(workFolder(place.roots, name)), asLogLine)
    logs.set(name, log)
    return log
  }
  /** How well it fits, where what it measured counts for more than its kind, and its kind for more than a factor. */
  let fit = -1
  const isAlike = (one: Pick<Work, 'kind'>): number => (one.kind === kind ? 1 : 0)
  for (const one of ended.sort((some, other) => isAlike(other) - isAlike(some) || other.endedAt - some.endedAt)) {
    const { name, sessions } = one
    // Those of the same kind stand in front, so no later one can fit better.
    if (fit >= 5 + 2 * isAlike(one)) break
    const [agents, log] = await Promise.all([readEntries($, agentsFolder(workFolder(place.roots, name)), asHelper), logOf(name)])
    if (agents.unreadable.length + log.unreadable.length > 0) continue
    const helpers = agents.items.map(({ value }) => value)
    const minutes = Object.fromEntries(minutesByJob(helpers, log.items, sessions.at(-1)?.name ?? ''))
    if (Object.keys(minutes).length === 0) continue
    const factors = factorsOf(sessions, helpers, log.items)
    const its = 4 * Number(Object.keys(minutes).some(isMain)) + 2 * isAlike(one) + Number(factors !== null)
    if (its <= fit) continue
    fit = its
    found = { ...own, factors: factors ?? { minutes: null, agents: null }, minutes }
  }
  let points: number | null = null
  for (const { name } of ended.sort((some, other) => other.endedAt - some.endedAt)) {
    const { items, unreadable } = await logOf(name)
    points = unreadable.length > 0 ? null : pointsForEach(items)
    if (points !== null) break
  }
  const last = { ...found, points }
  await $.state.set(key, last)
  return last
}

export async function holdsFolder($: EngineInterface, scope: Scope): Promise<boolean> {
  return (await look($, scope)).kind === 'holds'
}

/**
 * Notes what the coordinator was told beside the end: once a session what was first counted, and that the work does not fit
 * into the week, with the question what comes first. A line that cannot be written is written by the next answer, so nobody is told.
 */
export async function noteTold(
  $: EngineInterface,
  scope: Scope,
  { work, lines }: Records,
  { session, forecast, parts, tooMuch, pause }: Outlook,
): Promise<void> {
  if (linesIn(lines, session.name, 'counted').length === 0) {
    const counted = { minutes: Math.round(forecast.minutes ?? 0), agents: forecast.toCome.length, parts: parts.open }
    await logLine($, scope, 'counted', counted, work.name)
  }
  // Left out where nobody can be asked yet, so that the question still comes once parts have come into the plan.
  if (tooMuch !== null && !tooMuch.wasTold && (tooMuch.canAsk || fullIn(lines, session.name, pause.resetsAt) !== null)) {
    const { stop, hasExtra } = tooMuch.need
    await logLine($, scope, 'weekFull', { stop, hasExtra }, work.name)
  }
}

/**
 * Notes in the log what the person was told of the end, where that is new: the end, that one no longer holds, or that nobody
 * is planned any more. The first end is held against the real one, and by the last each conversation says what has changed.
 * `hasWeek` is whether the answer named the week as well.
 */
export async function keepSaid(
  $: EngineInterface,
  scope: Scope,
  { work, lines }: Records,
  { session, now, forecast, parts, likely, end, said, move, isHeld, pause }: Outlook,
  hasWeek = true,
): Promise<void> {
  if (isHeld) return
  const tell = (line: LogFields<'toldEnd'>) => logLine($, scope, 'toldEnd', line, work.name)
  const left = leftIn(lines, session.name)
  if (forecast.isDone && left !== parts.planned) await tell({ end: timeAt(now), parts: parts.all, agents: parts.planned, as: ['noneLeft'] })
  // A time is taken back once. As a least it stands in front of no later answer.
  if (likely === null && said !== null && move === 'gone') await tell({ end: said.end, parts: said.parts, as: ['gone', ...said.as] })
  if (likely === null) return
  // Beside a least the person hears of the week alone, which counts until an end is told.
  const isPaused = pause.isAhead || (end === null && said?.as.includes('paused') === true)
  const ways = { least: end === null, anyMoment: endIn(likely) < 1, paused: isPaused, week: hasWeek || said?.as.includes('week') === true }
  const as = (['least', 'anyMoment', 'paused', 'week'] as const).filter((way) => ways[way])
  // An end told again goes with the parts it was first told for.
  const isAgain = move === 'same' && said?.end === end
  if (isAgain && left === null && said.as.join() === as.join()) return
  await tell({ end: end ?? timeAt(now + endIn(likely) * 60_000), parts: isAgain ? said.parts : parts.all, as })
}

/** The outlook of the session this conversation works in, for the end of an agent, with its records, or `null`. */
export async function readOwn(
  $: EngineInterface,
  scope: Scope,
): Promise<{ readonly records: Records; readonly outlook: Outlook } | null> {
  if (!(await holdsFolder($, scope))) return null
  const read = await readRecords($, scope)
  const session = read.kind === 'read' ? findOpenSession(read.records.work) : null
  if (read.kind !== 'read' || session === null) return null
  const outlook = await readOutlook($, scope, read.records, session)
  return outlook === null ? null : { records: read.records, outlook }
}
