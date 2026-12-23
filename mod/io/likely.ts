// What the likely end is reckoned from, the work's earlier sessions among it, and what the log keeps of what was told.
import type { EngineInterface } from 'claude-code'
import { type Forecast, forecastOf, minutesByJob, pointsForEach } from '../core/forecast.ts'
import { findOpenSession } from '../core/holder.ts'
import { factorsOf, firstOf, isTooMuch, type Likely, likelyOf, type Parts, partsIn, wasTold, type WeekNeed } from '../core/likely.ts'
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
  readonly parts: Parts
  /** `null` where nothing measured says one. */
  readonly likely: Likely | null
  /** Whether an earlier session or this one's first agents gave a figure to go by. */
  readonly hasFigures: boolean
  readonly isStopped: boolean
  /** Whether the person's stop or the week holds something back. */
  readonly isHeld: boolean
  /** That the work takes the week past the stop, or `null` where it fits or that is not known. */
  readonly tooMuch: { readonly need: WeekNeed; readonly points: number; readonly resetsAt: string | null; readonly wasTold: boolean } | null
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
  const forecast = forecastOf(known, minutesByJob(helpers, lines, session.name), now)
  const parts = partsIn(known)
  if (forecast === null || parts === null) return null
  const { toCome, isDone, unmeasured } = forecast
  const stand = await readStand($, scope)
  // The level calls for no repair, so one that a stop holds back is found in the ledger alone.
  const isWaiting = ledger.some(
    ({ kind, trigger = '' }) => (kind === 'dispatch' || kind === 'message') && ['go-on', 'reset', 'slot'].includes(trigger),
  )
  const isStopped = session.stoppedAt !== null
  const isHeld = (toCome.length > 0 || isWaiting) && (isStopped || stand?.isHeld === true)
  const earlier = work.sessions.filter(({ name }) => name !== session.name)
  const factors = factorsOf(earlier, helpers, lines)
  // Once all is done there is no end to name, and what a stop holds back has no time where only those at work now were measured.
  const isUnknown = isDone || (isHeld && toCome.every((job) => unmeasured.includes(job)))
  const likely = isUnknown ? null : likelyOf({ forecast, parts, factors, session: session.name, helpers, lines, now })
  const points = pointsForEach(lines)
  const outlook = { session, now, forecast, parts, likely, hasFigures: factors !== null || parts.isBegun, isStopped, isHeld }
  if (likely === null || isHeld || points === null || stand === null) return { ...outlook, tooMuch: null }
  const need: WeekNeed = {
    share: stand.share,
    stop: stand.stop,
    need: (likely.agents.likely ?? likely.agents.from) * points,
    hasExtra: session.mayUseCredits === true,
  }
  if (!isTooMuch(need)) return { ...outlook, tooMuch: null }
  return { ...outlook, tooMuch: { need, points, resetsAt: stand.resetsAt, wasTold: wasTold(need, lines) } }
}

/** The end an answer names, or the least where it names no likely one, in minutes from now. */
export const endIn = ({ minutes }: Likely): number => minutes.likely ?? minutes.from

export async function holdsFolder($: EngineInterface, scope: Scope): Promise<boolean> {
  return (await look($, scope)).kind === 'holds'
}

/**
 * Notes what the coordinator was told: what was first counted and the end it was first told, each once a session, that the
 * work does not fit into the week, and the end of this answer. A line that cannot be written is written by the next
 * answer, so nobody is told.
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
    await logLine($, scope, 'toldEnd', { end }, work.name)
  }
  if (tooMuch !== null && !tooMuch.wasTold) {
    const { stop, hasExtra } = tooMuch.need
    await logLine($, scope, 'weekFull', { stop, hasExtra }, work.name)
  }
  await $.state.set({ plugin: 'orchestra', key: 'saidEnd' }, end)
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
