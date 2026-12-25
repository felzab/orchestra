// What the likely end is reckoned from, the work's earlier sessions among it, and what the log keeps of what was told.
import type { EngineInterface } from 'claude-code'
import { type Forecast, forecastOf, minutesByJob, pointsForEach } from '../core/forecast.ts'
import { findOpenSession } from '../core/holder.ts'
import {
  asTold,
  endIn,
  factorsOf,
  firstOf,
  inTheirRounds,
  isTooMuch,
  type Likely,
  likelyOf,
  type Move,
  moveOf,
  type Parts,
  partsIn,
  saidIn,
  wasTold,
  type WeekNeed,
} from '../core/likely.ts'
import type { LastWork, SaidEnd } from '../../types/index.d.ts'
import { agentsFolder, logFolder, planFile, workFile, workFolder } from '../core/paths.ts'
import {
  asHelper,
  asLogLine,
  asPlan,
  asWork,
  type Helper,
  type LedgerEntry,
  type LogLine,
  type Plan,
  type Session,
  type Work,
} from '../core/records.ts'
import { timeAt } from '../core/time.ts'
import type { Scope, Unreadable } from '../core/types.ts'
import { look, readHeld } from './holder.ts'
import { readOpen } from './ledger.ts'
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
}

/** The records of the work that stands in the folder, whichever conversation holds it. */
export async function readRecords(
  $: EngineInterface,
  scope: Scope,
): Promise<
  | { readonly kind: 'read'; readonly records: Records }
  | { readonly kind: 'noWork' }
  | { readonly kind: 'unreadable'; readonly files: readonly Unreadable[] }
> {
  const held = await readHeld($, scope)
  if (held.kind === 'unreadable') return { kind: 'unreadable', files: [held.file] }
  if (held.kind === 'missing') return { kind: 'noWork' }
  const folder = workFolder(scope.place.roots, held.value.work)
  const [work, plan, agents, log, ledger] = await Promise.all([
    readJson($, workFile(folder), asWork),
    readJson($, planFile(folder), asPlan),
    readEntries($, agentsFolder(folder), asHelper),
    readLines($, logFolder(folder), asLogLine),
    readOpen($, scope, held.value.work),
  ])
  // A figure from half of the records would be a wrong one.
  const unread = [work, plan].flatMap((one) => (one.kind === 'unreadable' ? [one.file] : []))
  const files = [...unread, ...agents.unreadable, ...log.unreadable, ...ledger.unreadable]
  if (files.length > 0) return { kind: 'unreadable', files }
  if (work.kind !== 'found' || work.value.end !== null) return { kind: 'noWork' }
  return {
    kind: 'read',
    records: {
      work: work.value,
      plan: plan.kind === 'found' ? plan.value : null,
      helpers: agents.items.map(({ value }) => value),
      lines: log.items,
      ledger: ledger.items,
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
  /** The end last told in this session, and how this one differs from it. */
  readonly said: SaidEnd | null
  readonly move: Move
  /** That the work takes the week past the stop, or `null` where it fits or that is not known. */
  readonly tooMuch: {
    readonly need: WeekNeed
    readonly points: number
    readonly resetsAt: string | null
    /** Whether the work then goes on by itself, as the person set it and as the time of the reset lets it. */
    readonly goesOn: boolean
    readonly wasTold: boolean
  } | null
}

/** `null` where the session has no item. */
export async function readOutlook(
  $: EngineInterface,
  scope: Scope,
  { work, plan, helpers, lines, ledger }: Records,
  session: Session,
): Promise<Outlook | null> {
  const now = await $.clock.now()
  const known = { kind: work.kind, plan, session, helpers }
  const parts = partsIn(known)
  const earlier = work.sessions.filter(({ name }) => name !== session.name)
  const ownFactors = factorsOf(earlier, helpers, lines)
  const ownMinutes = minutesByJob(helpers, lines, session.name)
  const forecastBy = (some: ReadonlyMap<string, number>) => forecastOf({ ...known, helpers: inTheirRounds(helpers, lines) }, some, now)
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
  const reckoned = likelyOf({ forecast, parts, factors, isOfOtherWork, session: session.name, helpers, lines, now, isHeld })
  // Once all is done there is no end to name. Nor is there one where a build at work or to come was never measured, where
  // only those at work now were measured and a stop holds the rest back, or where nothing is left of what was counted and
  // somebody without a time is still at work or to come.
  const isLate = reckoned !== null && endIn(reckoned) < 1
  const isUnknown =
    isDone ||
    unmeasured.includes('build') ||
    (isHeld && toCome.length > 0 && toCome.every((job) => unmeasured.includes(job))) ||
    (isLate && unmeasured.length > 0)
  const points = pointsForEach(lines)
  const { value: kept = null } = await $.state.get({ plugin: 'orchestra', key: 'saidEnd' })
  const said = saidIn(kept, lines, session.name)
  // A time that was told goes where none can be told any more, unless a stop or the end of all is why.
  const isGone = !isHeld && !isDone && said !== null && !said.isLeast
  const isKnown = reckoned !== null && !isUnknown
  const move = isKnown ? moveOf(reckoned, said, now, forecast.minutes ?? 0) : isGone ? 'gone' : 'same'
  // What a stop holds is told from its end on, and as no moment. The log holds the end first told alone, and a later one may
  // have been told since, so only what this conversation told is told again.
  const isOwn = kept?.session === session.name
  const { likely, end } = isKnown ? asTold(reckoned, isHeld || !isOwn ? null : said, move, now) : { likely: null, end: null }
  const outlook = {
    ...{ session, now, forecast, minutes, parts, likely, end, hasFigures: factors !== null || parts.isBegun, isStopped, isHeld },
    ...{ said, move },
  }
  if (likely === null || isHeld || points === null || stand === null) return { ...outlook, tooMuch: null }
  const need: WeekNeed = {
    share: stand.share,
    stop: stand.stop,
    need: (likely.agents.likely ?? likely.agents.from) * points,
    within: endIn(likely) < 1 || stand.resetsAt === null ? 1 : Math.min(1, (Date.parse(stand.resetsAt) - now) / 60_000 / endIn(likely)),
    hasExtra: session.mayUseCredits === true,
  }
  if (!isTooMuch(need)) return { ...outlook, tooMuch: null }
  const { resetsAt } = stand
  // It goes on by itself where the reset lies at most a day ahead as the work pauses, which is before the whole need is met.
  const pausesAt = now + ((endIn(likely) * (stand.stop - stand.share)) / need.need) * 60_000
  const goesOn = stand.continueAfterReset && resetsAt !== null && Date.parse(resetsAt) - pausesAt <= 24 * 60 * 60_000
  return { ...outlook, tooMuch: { need, points, resetsAt, goesOn, wasTold: wasTold(need, lines, session.name) } }
}

/**
 * What the newest ended work of the project measured, of those that measured a job. One that measured what the open work is
 * about comes before any other, since one the coordinator built itself measures no build. Then comes one of the same kind,
 * and then one that left a factor, which none does after a single agent. Where none left one, the minutes go by a fixed one.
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
  let found: LastWork = { ...own, factors: null, minutes: {} }
  /** How well it fits, where what it measured counts for more than its kind, and its kind for more than a factor. */
  let fit = -1
  const isAlike = (one: Pick<Work, 'kind'>): number => (one.kind === kind ? 1 : 0)
  for (const one of ended.sort((some, other) => isAlike(other) - isAlike(some) || other.endedAt - some.endedAt)) {
    const { name, sessions } = one
    // Those of the same kind stand in front, so no later one can fit better.
    if (fit >= 5 + 2 * isAlike(one)) break
    const folder = workFolder(place.roots, name)
    const [agents, log] = await Promise.all([readEntries($, agentsFolder(folder), asHelper), readLines($, logFolder(folder), asLogLine)])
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
  await $.state.set(key, found)
  return found
}

export async function holdsFolder($: EngineInterface, scope: Scope): Promise<boolean> {
  return (await look($, scope)).kind === 'holds'
}

/**
 * Notes what the coordinator was told: what was first counted and the end it was first told, each once a session, that the
 * work does not fit into the week. A line that cannot be written is written by the next answer, so nobody is told.
 */
export async function noteTold(
  $: EngineInterface,
  scope: Scope,
  { work, lines }: Records,
  { session, now, forecast, parts, likely, isHeld, tooMuch }: Outlook,
): Promise<void> {
  if (firstOf(lines, session.name, 'counted') === null) {
    const counted = { minutes: Math.round(forecast.minutes ?? 0), agents: forecast.toCome.length, parts: parts.open }
    await logLine($, scope, 'counted', counted, work.name)
  }
  if (likely === null || isHeld) return
  const end = timeAt(now + endIn(likely) * 60_000)
  if (likely.minutes.likely !== null && firstOf(lines, session.name, 'toldEnd') === null) {
    await logLine($, scope, 'toldEnd', { end, parts: parts.all }, work.name)
  }
  if (tooMuch !== null && !tooMuch.wasTold) {
    const { stop, hasExtra } = tooMuch.need
    await logLine($, scope, 'weekFull', { stop, hasExtra }, work.name)
  }
}

/** Keeps the end an answer in this conversation told, by which the next one says that it has moved. */
export async function keepSaid($: EngineInterface, { session, now, parts, likely, end, said, move, isHeld }: Outlook): Promise<void> {
  const key = { plugin: 'orchestra', key: 'saidEnd' } as const
  // A time is taken back once. As a least it stands in front of no later answer.
  if (likely === null && said !== null && move === 'gone') await $.state.set(key, { ...said, isLeast: true })
  if (likely === null || isHeld) return
  const least = timeAt(now + endIn(likely) * 60_000)
  // An end told again goes with the parts it was first told for.
  const told = move === 'same' && said?.end === end ? said.parts : parts.all
  await $.state.set(key, { session: session.name, end: end ?? least, parts: told, isLeast: end === null })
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
