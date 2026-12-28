// When a work without a plan will be done and what it takes of the week, by the ended ones on this computer.
import type { EngineInterface } from 'claude-code'
import { findOpenSession } from '../core/holder.ts'
import { type AskedPoint, askedPoints } from '../core/due.ts'
import { toMend } from '../core/covered.ts'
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
  type LogLine,
  openEntries,
  type Plan,
  type Ruling,
  type Session,
  type Work,
} from '../core/records.ts'
import { isChecker, isSimple, type Level, levelOf, linesOfOwnSize } from '../core/simple.ts'
import type { Place, Roots, Scope, Section, Unreadable } from '../core/types.ts'
import { runs } from '../io/agents.ts'
import { look, readHeld } from '../io/holder.ts'
import { readRate, wholeRulings } from '../io/likely.ts'
import { readTier } from '../io/plan-tier.ts'
import { readEntries, readJson, readLines } from '../io/store.ts'
import { readUsage } from '../io/usage.ts'
import { readStand } from '../io/week-held.ts'
import { findAllWorks } from '../io/works.ts'
import { estimateTexts, plans } from '../text/estimate.ts'
import { type Range, simpleEndTexts as texts } from '../text/estimate-simple.ts'
import { readLooks, sizeOf, tipOfSession } from './check-order.ts'

/** How many ended sessions a figure rests on at most, how many are opened to find them, and from how many on it stands. */
const counted = 5
const opened = 20
const fewest = 2
/**
 * From so many changed lines on the minutes of the ended works, which were mostly small, say nothing of a work, whether it is
 * checked part by part or once at its end. In proportion to the two large works that were measured, which the text of `begin`
 * names, one of this size takes 18 to 45 minutes, as long as the longest of the trials below.
 */
export const fewestInPart = 2500
/** Above so many times the middle one the computer slept, or a question waited for the person. */
const tooLong = 4

/**
 * What stands in until two of the person's own have ended, by the records of 39 trial runs of orchestra's of 26 and 28
 * December 2026: 22 that one agent checked and 17 that two did. The shortest, the middle and the longest of each, and
 * `mostly`, under which 16 of the 22 and 12 of the 17 stayed. The two longest were a page with its flyer and a workbook.
 * 16 of the 22 and three of the 17 ran on a full computer, which can only have made them longer. They count all the same:
 * the six other works that one agent checked were small, and alone they would promise too little.
 */
const trials: Readonly<Record<Level, { readonly whole: Range; readonly rest: Range }>> = {
  simple: { whole: { from: 1, likely: 4, to: 40, mostly: 10 }, rest: { from: 1, likely: 3, to: 27 } },
  thorough: { whole: { from: 3, likely: 18, to: 44, mostly: 20 }, rest: { from: 3, likely: 12, to: 32 } },
}

/** What the ended ones took: minutes from the start to the end, and from the first check on, and points of the week. */
interface Past {
  /** How many of the person's own it rests on. */
  readonly count: number
  readonly whole: Range
  readonly rest: Range
  readonly points: readonly number[]
}

const minutesFrom = (from: string, to: string): number => (Date.parse(to) - Date.parse(from)) / 60_000

/** When the first of those who check it was sent out, or `null` before that. */
function firstCheck(helpers: readonly Helper[], { name }: Session): string | null {
  const sent = helpers.flatMap((one) => (isChecker(one) && one.session === name ? (one.dispatchedAt ?? []) : []))
  return sent.sort((one, other) => Date.parse(one) - Date.parse(other))[0] ?? null
}

/** The points of the week from the session's start to `now`, or to its end, or `null` where no two readings of one week are there. */
function pointsOf(lines: readonly LogLine[], { name }: Session, now = readingsIn(lines, name, 'end')): number | null {
  const start = readingsIn(lines, name, 'start')
  if (start === null || now === null || start.resetsAt === null || start.resetsAt !== now.resetsAt) return null
  return Math.max(0, now.percent - start.percent)
}

/**
 * Of an even number the trials' middle one says which lies far off: of two, neither does by the middle between them. It is
 * that of the longer trials, so that no work of an ordinary length is taken for one in which the computer slept.
 */
function rangeOf(figures: readonly number[], { likely: ofTrials }: Range): Range {
  const most = (middle(figures.length % 2 === 0 ? [...figures, ofTrials] : figures, 1) ?? 0) * tooLong
  const usual = figures.filter((one) => one <= most)
  return { from: Math.min(...usual), likely: middle(usual, 1) ?? 0, to: Math.max(...usual) }
}

/**
 * The last ended sessions without a plan that somebody checked, or `null` where too few have ended. One taken up in another
 * conversation lay idle between.
 */
async function readPast($: EngineInterface, roots: Roots): Promise<Past | null> {
  const ended = (await findAllWorks($, roots)).items
    .filter((work) => isSimple(work, null))
    .flatMap(({ name, sessions }) => sessions.map((session) => ({ session, end: session.end ?? '', folder: workFolder(roots, name) })))
    .filter(({ session, end }) => end !== '' && session.conversations.length === 1)
    .sort((one, other) => Date.parse(other.end) - Date.parse(one.end))
  const read = await Promise.all(
    ended.slice(0, opened).map(async ({ session, end, folder }) => {
      const [plan, helpers, log] = await Promise.all([
        readJson($, planFile(folder), asPlan),
        readEntries($, agentsFolder(folder), asHelper),
        readLines($, logFolder(folder), asLogLine),
      ])
      const checkedAt = firstCheck(helpers.items.map(({ value }) => value), session)
      if (plan.kind !== 'missing' || checkedAt === null) return []
      return [{ whole: minutesFrom(session.start, end), rest: minutesFrom(checkedAt, end), points: pointsOf(log.items, session) }]
    }),
  )
  const last = read.flat().slice(0, counted)
  if (last.length < fewest) return null
  return {
    count: last.length,
    whole: rangeOf(last.map(({ whole }) => whole), trials.thorough.whole),
    rest: rangeOf(last.map(({ rest }) => rest), trials.thorough.rest),
    points: last.flatMap(({ points }) => points ?? []),
  }
}

/** What an agent took of the week in the project's newest ended work that measured it, or `null` where none did. */
async function readPlanRate($: EngineInterface, scope: Scope): Promise<number | null> {
  const { roots, workspace } = scope.place
  const ended = (await findAllWorks($, roots)).items.flatMap((work) =>
    work.workspace === workspace && work.end !== null ? [{ work, endedAt: Date.parse(work.end.at) }] : [],
  )
  const [newest] = ended.sort((one, other) => other.endedAt - one.endedAt)
  if (newest === undefined) return null
  const { items, unreadable } = await readLines($, logFolder(workFolder(roots, newest.work.name)), asLogLine)
  return (await readRate($, scope, { work: newest.work, lines: unreadable.length > 0 ? [] : items }))?.points ?? null
}

/** For the playback of a work that goes by a plan: what an agent takes of the week, where the account has one, and what it needs to go on. */
async function sayPlanWeek($: EngineInterface, scope: Scope): Promise<readonly string[]> {
  if ((await readUsage($)).kind === 'noWeeklyWindow') return [estimateTexts.staysOn]
  const points = await readPlanRate($, scope)
  return [`${estimateTexts.beforePlan(points, points === null ? await readTier($) : null)} ${estimateTexts.staysOn}`]
}

/**
 * What a work without a plan takes of the week: by the `points` of the person's own, and reckoned where these are too few or
 * the work is far larger. Where the plan is known, what is left of the week stands behind it, so that a work that does not
 * fit is seen before the yes. Nothing where the account has no week.
 */
async function sayWeekAhead($: EngineInterface, scope: Scope, points: readonly number[]): Promise<readonly string[]> {
  if ((await readUsage($)).kind === 'noWeeklyWindow') return []
  const tier = await readTier($)
  const took = points.length < fewest ? [texts.reckonedOfWeek(tier)] : [texts.tookOfWeek(points), ...texts.ofLargerWork(tier)]
  const stand = plans[tier ?? ''] === undefined ? null : await readStand($, scope)
  return stand === null ? took : [...took, texts.leftOfWeek(stand.share, stand.stop)]
}

/** For the question whether to build it: how long the last ones took, and how much of the week, also of one that goes by a plan. */
export function pastSection($: EngineInterface): Section {
  return {
    name: 'how long such a work takes',
    lines: async (scope) => {
      const [past, planWeek] = await Promise.all([readPast($, scope.place.roots), sayPlanWeek($, scope)])
      // No level is chosen before the yes, so whoever chooses it reads both.
      const took = past === null ? texts.tookInTrials(trials.simple.whole, trials.thorough.whole) : texts.took(past.count, past.whole, trials.simple.whole, trials.thorough.whole)
      return [[texts.beforeYes, took, texts.tookLarge, ...(await sayWeekAhead($, scope, past?.points ?? []))].join(' '), ...planWeek]
    },
  }
}

/** Whether this file answers for the work, and not the forecast by the parts of a plan. */
export const goesByPast = ({ work, plan }: Records): boolean => isSimple(work, plan)

/**
 * When somebody was sent to check the session's work, or `null` before that. A message to whoever knows the work does it for
 * a later wish. What came before the last wish of the session does not count, since `end` asks for a check of that one.
 */
function checkSentAt({ helpers, lines }: Records, session: Session): string | null {
  const ofSession = lines.filter((line) => line.session === session.name)
  const wishAt = ofSession.findLast((line) => line.kind === 'wentOn' && line.operation === 'open')?.at ?? session.start
  const isSince = (at = ''): boolean => Date.parse(at) >= Date.parse(wishAt)
  const isAsked = (line: LogLine): boolean =>
    line.kind === 'messaged' && isSince(line.at) && helpers.some((one) => isChecker(one) && one.name === line.agent)
  return firstCheck(helpers.filter((one) => isSince(one.dispatchedAt)), session) ?? ofSession.find(isAsked)?.at ?? null
}

/** What the check of a session's work says of when it is done. */
export interface CheckStand {
  /** When somebody was sent to check what was built last, or `null` while that is still being built. */
  readonly sentAt: string | null
  /** Whether more may be built behind what was checked, as the next part of a large work. */
  readonly isPart: boolean
  /** Whether what was built is so large that the ended works, which were mostly small, say nothing of its time. */
  readonly isLarge: boolean
  /** How many changed lines the session has committed in all, and 0 where it has no Git. */
  readonly lines: number
  /** Whether a session of the work has ended before, so that these lines are not all of the work's. */
  readonly isPartOfWork: boolean
}

/** Whether this session is not the first of its work, as of a later wish or a next stage. */
const isLater = ({ sessions }: Pick<Work, 'sessions'>, { name }: Session): boolean => sessions[0]?.name !== name

/**
 * Where the check of the session's work stands, by its commits and by what was checked of them. No record says which part of
 * a large work is its last.
 */
export async function findCheckStand($: EngineInterface, { roots, workspace }: Place, records: Records, session: Session): Promise<CheckStand> {
  const firstAt = checkSentAt(records, session)
  const tip = await tipOfSession($, workspace, session)
  const isPartOfWork = isLater(records.work, session)
  if (tip === null) return { sentAt: firstAt, isPart: false, isLarge: false, lines: 0, isPartOfWork }
  const { looks, checkers } = await readLooks($, { folder: workFolder(roots, records.work.name), session })
  const isSince = (at: string): boolean => firstAt !== null && Date.parse(at) >= Date.parse(firstAt)
  const whole = looks.filter(({ isOneHarm }) => !isOneHarm)
  const since = whole.filter(({ askedAt }) => isSince(askedAt))
  const linesFrom = async (base: string | null, commit = tip): Promise<number> => (base === null ? 0 : sizeOf($, workspace, base, commit))
  const before = whole.findLast(({ askedAt }) => !isSince(askedAt))?.commit ?? null
  const lines = await linesFrom(session.beganAt ?? before)
  const isLarge = (before === null ? lines : await linesFrom(before)) >= fewestInPart
  const [first] = since
  // More than a repair is a part of its own, as for `end`.
  if (first === undefined || (await linesFrom(first.commit)) <= linesOfOwnSize) return { sentAt: firstAt, isPart: false, isLarge, lines, isPartOfWork }
  const isOut = (await Promise.all(checkers.map((one) => runs($, one)))).includes(true)
  if (!isOut && (await linesFrom(since.at(-1)?.commit ?? null)) > linesOfOwnSize) return { sentAt: null, isPart: true, isLarge, lines, isPartOfWork }
  const sent = checkers.flatMap(({ session: name, dispatchedAt = '' }) => (name === session.name && isSince(dispatchedAt) ? [dispatchedAt] : []))
  return { sentAt: sent.sort((one, other) => Date.parse(one) - Date.parse(other)).at(-1) ?? firstAt, isPart: true, isLarge, lines, isPartOfWork }
}

/** Whether nobody is still to go out who checks the session's work, so that the week's stop holds nothing of it back. */
export const isCheckOut = ({ ledger }: Records, session: Session, { sentAt }: CheckStand): boolean =>
  session.way === 'quick' || (sentAt !== null && !ledger.some(({ kind }) => kind === 'dispatch' || kind === 'message'))

/** When the session will be done, in a few sentences. Where no record can say it, `namedBy` is who does. */
export async function sayEnd(
  $: EngineInterface,
  roots: Roots,
  session: Session,
  { sentAt, isPart, isLarge, lines, isPartOfWork }: CheckStand,
  namedBy: keyof typeof texts.namesEnd,
): Promise<string> {
  if (session.way === 'quick') return texts.quick
  const [began, now] = [Date.parse(session.start), await $.clock.now()]
  const soFar = `${texts.soFar(began, lines, now, isPartOfWork)} ${texts.namesEnd[namedBy]}`
  if (isLarge) return soFar
  const past = (await readPast($, roots)) ?? { count: 0, ...trials[levelOf(session.way)] }
  if (sentAt === null) {
    if (isPart) return soFar
    // One that another conversation took up lay idle since its start.
    const building = texts.building(session.conversations.length > 1 ? null : began, past, now)
    return namedBy === 'claude' ? `${building} ${texts.toldBefore}` : building
  }
  const check = [Date.parse(sentAt), past.count, past.rest, now] as const
  return isPart ? (texts.endsSoFar(...check) ?? soFar) : texts.ends(...check)
}

/** What the session took of the week, for its end, or `null` where the account gives no week. Of an ended one the log says it. */
export async function sayWeekAtEnd($: EngineInterface, { work, lines }: Pick<Records, 'work' | 'lines'>, session: Session): Promise<string | null> {
  const week = session.end === null ? await readUsage($) : null
  if (week !== null && week.kind !== 'read') return null
  const points = week === null ? pointsOf(lines, session) : pointsOf(lines, session, { at: '', agents: 0, ...week })
  return points === null ? null : texts.ofWeek(points, isLater(work, session))
}

/** What the session took of the week so far and the last ones in all, or `null` where the account gives no week. */
export async function sayWeek($: EngineInterface, roots: Roots, { work, lines }: Records, session: Session): Promise<string | null> {
  const week = await readUsage($)
  if (week.kind !== 'read') return null
  const soFar = pointsOf(lines, session, { at: '', agents: 0, ...week })
  const points = (await readPast($, roots))?.points ?? []
  const said = [...(soFar === null ? [] : [texts.ofWeek(soFar, isLater(work, session))]), ...(points.length < fewest ? [] : [texts.tookOfWeek(points)])]
  return said.length === 0 ? null : said.join(' ')
}

/** A figure of the week as Claude Code gives it. */
export interface Reading {
  readonly percent: number
  readonly resetsAt: string | null
}

export interface WeekLine extends Reading {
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

/** The middle one, or of an even number the mean of the two there, or `undefined` where there are fewer than `fewest`. */
export function middle(figures: readonly number[], fewest: number): number | undefined {
  if (figures.length < fewest) return undefined
  const sorted = figures.toSorted((one, other) => one - other)
  const [low, high] = [sorted[Math.ceil(sorted.length / 2) - 1], sorted[Math.floor(sorted.length / 2)]]
  return low === undefined || high === undefined ? undefined : (low + high) / 2
}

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

export async function holdsFolder($: EngineInterface, scope: Scope): Promise<boolean> {
  return (await look($, scope)).kind === 'holds'
}
