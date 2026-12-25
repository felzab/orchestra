// What the likely end is reckoned from, the work's earlier sessions among it, and what the log keeps of what was told.
import type { EngineInterface } from 'claude-code'
import { type AskedPoint, askedPoints } from '../core/due.ts'
import { type Forecast, forecastOf, minutesByJob, mostAtOnce, pointsForEach } from '../core/forecast.ts'
import { findOpenSession } from '../core/holder.ts'
import {
  asTold,
  endIn,
  factorsOf,
  firstOf,
  fullIn,
  hasPaused,
  inTheirRounds,
  isDue,
  isSameStop,
  isTooMuch,
  type Likely,
  likelyOf,
  type Move,
  moveOf,
  type Parts,
  partsIn,
  type PauseStand,
  pauseOf,
  saidIn,
  type WeekNeed,
} from '../core/likely.ts'
import type { LastWork, SaidEnd } from '../../types/index.d.ts'
import { agentsFolder, ledgerFolder, logFolder, planFile, workFile, workFolder } from '../core/paths.ts'
import {
  asHelper,
  asLedgerLine,
  asLogLine,
  asPlan,
  asWork,
  type Helper,
  type LedgerEntry,
  type LogLine,
  openEntries,
  type Plan,
  type Session,
  type Work,
} from '../core/records.ts'
import { timeAt } from '../core/time.ts'
import type { Gathered, Scope, Unreadable } from '../core/types.ts'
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
}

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
  const [work, plan, agents, log, ledger] = await Promise.all([
    readJson($, workFile(folder), asWork),
    readJson($, planFile(folder), asPlan),
    readEntries($, agentsFolder(folder), asHelper),
    readLines($, logFolder(folder), asLogLine),
    readLines($, ledgerFolder(folder), asLedgerLine),
  ])
  // A figure from half of the records would be a wrong one.
  const unread = [work, plan].flatMap((one) => (one.kind === 'unreadable' ? [one.file] : []))
  const files = [...unread, ...agents.unreadable, ...log.unreadable, ...ledger.unreadable]
  if (files.length > 0) return { kind: 'unreadable', files }
  if (work.kind !== 'found') return { kind: 'noWork', ended: null }
  if (work.value.end !== null) return { kind: 'noWork', ended: work.value }
  return {
    kind: 'read',
    records: {
      work: work.value,
      plan: plan.kind === 'found' ? plan.value : null,
      helpers: agents.items.map(({ value }) => value),
      lines: log.items,
      ledger: openEntries(ledger.items),
      asked: askedPoints(ledger.items),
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
 * ran over the week's new beginning measures nothing. The weekly stop itself goes by this work alone.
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
  { work, plan, helpers, lines, ledger, asked = [] }: Records,
  session: Session,
): Promise<Outlook | null> {
  const now = await $.clock.now()
  const final = await finalOf($, scope, { work, session, plan })
  const known = { kind: work.kind, plan, session, helpers, final }
  const parts = partsIn(known, asked)
  const earlier = work.sessions.filter(({ name }) => name !== session.name)
  const ownFactors = factorsOf(earlier, helpers, lines)
  const ownMinutes = minutesByJob(helpers, lines, session.name)
  const atOnce = await readAtOnce($)
  const forecastBy = (some: ReadonlyMap<string, number>) => forecastOf({ ...known, helpers: inTheirRounds(helpers, lines) }, some, now, atOnce)
  const own = forecastBy(ownMinutes)
  if (own === null || parts === null) return null
  const last = ownFactors !== null && own.unmeasured.length === 0 ? null : await readLastWork($, scope, work)
  const factors = ownFactors ?? last?.factors ?? null
  const minutes = new Map([...Object.entries(last?.minutes ?? {}), ...ownMinutes])
  const forecast = forecastBy(minutes) ?? own
  const { toCome, isDone, unmeasured } = forecast
  const stand = await readStand($, scope)
  // The level calls for no repair, so one that a stop holds back is found in the ledger alone.
  const isWaiting = ledger.some(
    ({ kind, trigger = '' }) => (kind === 'dispatch' || kind === 'message') && ['go-on', 'reset', 'slot'].includes(trigger),
  )
  const isStopped = session.stoppedAt !== null
  const isHeld = (toCome.length > 0 || isWaiting) && (isStopped || stand?.isHeld === true)
  // One that counted before anything was measured leaves no factor, so its minutes alone can be what the time comes from.
  const isOfOtherWork =
    ownFactors === null && factors !== null && (factors.minutes !== null || unmeasured.length < own.unmeasured.length)
  const { value: kept = null } = await $.state.get({ plugin: 'orchestra', key: 'saidEnd' })
  const { value: left = null } = await $.state.get({ plugin: 'orchestra', key: 'saidNothingLeft' })
  const told = saidIn(kept, lines.toReversed(), session.name, scope.place.conversation)
  const lastFull = fullIn(lines, session.name)
  const hasExtra = session.mayUseCredits === true
  const isOver = told !== null && hasPaused(told, stand === null ? null : { ...stand, hasExtra }, lastFull, now)
  const said = isOver ? { ...told, isLeast: true, hasPause: false } : told
  const least = forecast.minutes ?? 0
  const wasNamed = !isHeld && !isDone && said !== null && !said.isLeast
  const stands = wasNamed && !isDue(said, now, least)
  // A time that still lies ahead is told again where nobody left was measured, where the level calls for readers of whom
  // none has reported yet, and where the plan has grown so far that a first one would wait for more parts to land.
  const counted = { ...forecast, minutes: stands ? least : forecast.minutes }
  const begun = stands ? { ...parts, isBegun: true } : parts
  const reckoned = likelyOf({ forecast: counted, parts: begun, factors, isOfOtherWork, session: session.name, helpers, lines, now, isHeld, stands })
  const rate = await readRate($, scope, { work, lines })
  // Nothing is left of what was counted, and somebody without a time is still at work or to come. The end first told can lift
  // the time reckoned from it, so the count itself says so.
  const isOpen = least < 1 && unmeasured.length > 0
  // Once all is done there is no end to name. Nor is there one where a build at work or to come was never measured, where
  // only those at work now were measured and a stop holds the rest back, or where the end is open and no time told before
  // still lies ahead.
  const isUnknown =
    isDone ||
    unmeasured.includes('build') ||
    (isHeld && toCome.length > 0 && toCome.every((job) => unmeasured.includes(job))) ||
    (isOpen && !stands)
  const isKnown = reckoned !== null && !isUnknown
  // A time that was told goes where none can be told any more, unless a stop or the end of all is why: once it is due, or at
  // once where a build that nobody measured has come in, since it did not count that one.
  const isTold = isOpen && reckoned?.minutes.likely !== null
  // Only the raised level left it without a reader, so what was told rests on this session, and nothing bears out an earlier end.
  const isRaised = factors === null && !parts.isBegun
  const moved = isKnown ? moveOf(reckoned, said, now, least, parts.isBegun || isRaised) : null
  const move = moved === null ? (wasNamed ? 'gone' : 'same') : isTold || (isRaised && moved === 'earlier') ? 'same' : moved
  // What a stop holds is told from its end on, and as no moment.
  const { likely, end } = isKnown ? asTold(reckoned, isHeld ? null : said, move, now) : { likely: null, end: null }
  const outlook = {
    ...{ session, now, forecast, minutes, parts, likely, end, hasFigures: factors !== null || parts.isBegun, isStopped, isHeld },
    ...{ said, move, isLeftHeard: left?.session === session.name && left.planned >= parts.planned },
    isWeekHeard: said?.hasWeek === true || firstOf(lines, session.name, 'counted') !== null,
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
  // No line stands before they could be asked. What was told of a week that is over says nothing of this one.
  const isHeard = lastFull === null ? said?.hasPause === true && !canAsk : !isOver && isSameStop(lastFull, need) && pause.move !== 'comes'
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
  { session, forecast, parts, tooMuch }: Outlook,
): Promise<void> {
  if (firstOf(lines, session.name, 'counted') === null) {
    const counted = { minutes: Math.round(forecast.minutes ?? 0), agents: forecast.toCome.length, parts: parts.open }
    await logLine($, scope, 'counted', counted, work.name)
  }
  // Left out where nobody can be asked yet, so that the question still comes once parts have come into the plan.
  if (tooMuch !== null && !tooMuch.wasTold && (tooMuch.canAsk || fullIn(lines, session.name) !== null)) {
    const { stop, hasExtra } = tooMuch.need
    await logLine($, scope, 'weekFull', { stop, hasExtra }, work.name)
  }
}

/**
 * Keeps the end an answer in this conversation told, by which the next one says that it has moved, or that nobody is planned
 * any more. Whoever asked, all that was new of the end stands in the log: the first is held against the real end, and the
 * last is what the next conversation goes by, and this one once Claude Code was closed and opened again. `hasWeek` is
 * whether the answer named the week as well.
 */
export async function keepSaid(
  $: EngineInterface,
  scope: Scope,
  { work }: Records,
  { session, now, forecast, parts, likely, end, said, move, isHeld, pause }: Outlook,
  hasWeek = true,
): Promise<void> {
  const key = { plugin: 'orchestra', key: 'saidEnd' } as const
  const nothingLeft = { plugin: 'orchestra', key: 'saidNothingLeft' } as const
  if (forecast.isDone && !isHeld) await $.state.set(nothingLeft, { session: session.name, planned: parts.planned })
  // A time is taken back once. As a least it stands in front of no later answer.
  if (said !== null && move === 'gone' && !isHeld) {
    await $.state.set(key, { ...said, isLeast: true, at: timeAt(now) })
    await logLine($, scope, 'toldEnd', { end: said.end, ...(said.parts === null ? {} : { parts: said.parts }), as: 'gone' }, work.name)
  }
  if (likely === null || isHeld) return
  await $.state.set(nothingLeft, null)
  const least = timeAt(now + endIn(likely) * 60_000)
  // An end told again goes with the parts it was first told for.
  const toldFor = move === 'same' && said?.end === end ? said.parts : parts.all
  const kept: SaidEnd = { session: session.name, end: end ?? least, parts: toldFor, isLeast: end === null, at: timeAt(now) }
  // Beside a least the person hears of the week alone, which counts until an end is told.
  const hasPause = pause.isAhead || (end === null && said?.hasPause === true)
  const isAnyMoment = endIn(likely) < 1
  await $.state.set(key, { ...kept, isAnyMoment, hasPause, hasWeek: hasWeek || said?.hasWeek === true })
  const isNew = move !== 'same' || isAnyMoment !== (said?.isAnyMoment === true) || hasPause !== (said?.hasPause === true)
  if (end === null || !isNew) return
  const as = isAnyMoment ? 'anyMoment' : hasPause ? 'paused' : null
  const told = { end: move === 'same' ? end : least, parts: parts.all }
  await logLine($, scope, 'toldEnd', as === null ? told : { ...told, as }, work.name)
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
