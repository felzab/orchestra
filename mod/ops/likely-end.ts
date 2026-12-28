// When a work will be done and what it takes of the week, by the ended ones on this computer.
import type { EngineInterface } from 'claude-code'
import { agentsFolder, logFolder, workFolder } from '../core/paths.ts'
import { asHelper, asLogLine, type Helper, type LedgerLine, type LogLine, openEntries, type Session, type Work } from '../core/records.ts'
import { fewestInPart, hasOneHarm, isNewPart, isReader, type Level, levelOf, wholeLooks } from '../core/check.ts'
import type { Roots, Scope, Section } from '../core/types.ts'
import { runs } from '../io/agents.ts'
import { readTier } from '../io/plan-tier.ts'
import { readEntries, readLines } from '../io/store.ts'
import { readUsage } from '../io/usage.ts'
import { readStand } from '../io/week-held.ts'
import { findAllWorks } from '../io/works.ts'
import { estimateTexts as texts, plans, type Range } from '../text/estimate.ts'
import { readCheckFacts, type Progress } from './progress.ts'

/** How many ended sessions a figure rests on at most, how many are opened to find them, and from how many on it stands. */
const counted = 5
const opened = 20
const fewest = 2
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
  const sent = helpers.flatMap((one) => (one.session === name && !isReader(one) ? (one.dispatchedAt ?? []) : []))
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
  const most = middle(figures.length % 2 === 0 ? [...figures, ofTrials] : figures) * tooLong
  const usual = figures.filter((one) => one <= most)
  return { from: Math.min(...usual), likely: middle(usual), to: Math.max(...usual) }
}

/**
 * The last ended sessions that somebody checked, or `null` where too few have ended. One taken up in another conversation lay
 * idle between.
 */
async function readPast($: EngineInterface, roots: Roots): Promise<Past | null> {
  const ended = (await findAllWorks($, roots)).items
    .flatMap(({ name, sessions }) => sessions.map((session) => ({ session, end: session.end ?? '', folder: workFolder(roots, name) })))
    .filter(({ session, end }) => end !== '' && session.conversations.length === 1)
    .sort((one, other) => Date.parse(other.end) - Date.parse(one.end))
  const read = await Promise.all(
    ended.slice(0, opened).map(async ({ session, end, folder }) => {
      const [helpers, log] = await Promise.all([
        readEntries($, agentsFolder(folder), asHelper),
        readLines($, logFolder(folder), asLogLine),
      ])
      const checkedAt = firstCheck(helpers.items.map(({ value }) => value), session)
      if (checkedAt === null) return []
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

/**
 * What a work takes of the week: by the `points` of the person's own, and reckoned where these are too few or
 * the work is far larger. Where the plan is known, what is left of the week stands behind it, so that a work that does not
 * fit is seen before the yes.
 */
async function sayWeekAhead($: EngineInterface, scope: Scope, tier: string | null, points: readonly number[]): Promise<readonly string[]> {
  const took = points.length < fewest ? [texts.reckonedOfWeek(tier)] : [texts.tookOfWeek(points), ...texts.ofLargerWork(tier)]
  const stand = plans[tier ?? ''] === undefined ? null : await readStand($, scope)
  return stand === null ? took : [...took, texts.leftOfWeek(stand.share, stand.stop)]
}

/** For the question whether to build it: how long the last ones took, and how much of the week. */
export function pastSection($: EngineInterface): Section {
  return {
    name: 'how long such a work takes',
    lines: async (scope) => {
      const past = await readPast($, scope.place.roots)
      // No level is chosen before the yes, so whoever chooses it reads both.
      const took = past === null ? texts.tookInTrials(trials.simple.whole, trials.thorough.whole) : texts.took(past.count, past.whole, trials.simple.whole, trials.thorough.whole)
      const hasWeek = (await readUsage($)).kind !== 'noWeeklyWindow'
      const tier = hasWeek ? await readTier($) : null
      return [[texts.beforeYes, took, texts.tookLarge, texts.addsReading(tier), ...(hasWeek ? await sayWeekAhead($, scope, tier, past?.points ?? []) : [])].join(' ')]
    },
  }
}

/**
 * When somebody was sent to check the session's work, or `null` before that. A message to whoever knows the work does it for
 * a later wish. What came before the last wish of the session does not count, since `end` asks for a check of that one.
 */
function checkSentAt(helpers: readonly Helper[], log: readonly LogLine[], session: Session): string | null {
  const ofSession = log.filter((line) => line.session === session.name)
  const wishAt = ofSession.findLast((line) => line.kind === 'wentOn' && line.operation === 'open')?.at ?? session.start
  const isSince = (at = ''): boolean => Date.parse(at) >= Date.parse(wishAt)
  const isAsked = (line: LogLine): boolean => line.kind === 'messaged' && isSince(line.at) && helpers.some(({ name }) => name === line.agent)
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
 * a large work is its last. Whether more than a repair stands behind the last look is asked as `end` asks it.
 */
export async function findCheckStand($: EngineInterface, progress: Progress, work: Work): Promise<CheckStand> {
  const { session, files } = progress
  const [facts, log] = await Promise.all([readCheckFacts(progress, work), files.log()])
  const { looks, checkers } = facts
  const firstAt = checkSentAt(checkers, log.items, session)
  const isPartOfWork = isLater(work, session)
  if ((await progress.tip()) === null) return { sentAt: firstAt, isPart: false, isLarge: false, lines: 0, isPartOfWork }
  const isSince = (at = ''): boolean => firstAt !== null && Date.parse(at) >= Date.parse(firstAt)
  const whole = wholeLooks(looks)
  const linesSince = async (commit: string | null): Promise<number> => (await progress.since(commit))?.size ?? 0
  const before = whole.findLast(({ askedAt }) => !isSince(askedAt))?.commit ?? null
  const lines = await linesSince(session.beganAt ?? before)
  const isLarge = (before === null ? lines : await linesSince(before)) >= fewestInPart
  const stand = { isLarge, lines, isPartOfWork }
  const first = whole.find(({ askedAt }) => isSince(askedAt))
  if (first === undefined) return { ...stand, sentAt: firstAt, isPart: false }
  const isOut = (await Promise.all(checkers.map((one) => runs($, one)))).includes(true)
  if (!isOut && isNewPart(facts)) return { ...stand, sentAt: null, isPart: true }
  const sent = checkers.filter((one) => one.session === session.name && isSince(one.dispatchedAt))
  // Somebody fresh who was given a later commit than the first got a part of its own.
  const isOfPart = sent.some((one) => !hasOneHarm(one) && (one.errand?.succeeds ?? null) === null && (one.reads ?? first.commit) !== first.commit)
  if (!isOfPart && (await linesSince(first.commit)) < fewestInPart) return { ...stand, sentAt: firstAt, isPart: false }
  const lastAt = sent.map(({ dispatchedAt = '' }) => dispatchedAt).sort((one, other) => Date.parse(one) - Date.parse(other)).at(-1)
  return { ...stand, sentAt: lastAt ?? firstAt, isPart: true }
}

/** Whether nobody is still to go out who checks the session's work, so that the week's stop holds nothing of it back. */
export const isCheckOut = (ledger: readonly LedgerLine[], session: Session, { sentAt }: CheckStand): boolean =>
  session.way === 'quick' || (sentAt !== null && !openEntries(ledger).some(({ kind }) => kind === 'dispatch' || kind === 'message'))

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
export async function sayWeekAtEnd($: EngineInterface, work: Work, log: readonly LogLine[], session: Session): Promise<string | null> {
  const week = session.end === null ? await readUsage($) : null
  if (week !== null && week.kind !== 'read') return null
  const points = week === null ? pointsOf(log, session) : pointsOf(log, session, week)
  return points === null ? null : texts.ofWeek(points, isLater(work, session))
}

/** What the session took of the week so far and the last ones in all, or `null` where the account gives no week. */
export async function sayWeek($: EngineInterface, roots: Roots, work: Work, log: readonly LogLine[], session: Session): Promise<string | null> {
  const week = await readUsage($)
  if (week.kind !== 'read') return null
  const soFar = pointsOf(log, session, week)
  const points = (await readPast($, roots))?.points ?? []
  const said = [...(soFar === null ? [] : [texts.ofWeek(soFar, isLater(work, session))]), ...(points.length < fewest ? [] : [texts.tookOfWeek(points)])]
  return said.length === 0 ? null : said.join(' ')
}

/** A figure of the week as Claude Code gives it. */
interface Reading {
  readonly percent: number
  readonly resetsAt: string | null
}

/** The line of a session's start and the one of its end, each only where the log holds it. */
function readingsIn(lines: readonly LogLine[], session: string, when: 'start' | 'end'): Reading | null {
  for (const line of lines) {
    const { kind, percent, resetsAt } = line
    if (kind !== 'usage' || line.session !== session || line.when !== when || typeof percent !== 'number') continue
    return { percent, resetsAt: typeof resetsAt === 'string' ? resetsAt : null }
  }
  return null
}

/** The middle one, or of an even number the mean of the two there. There is one at least. */
function middle(figures: readonly number[]): number {
  const sorted = figures.toSorted((one, other) => one - other)
  const [low = 0, high = 0] = [sorted[Math.ceil(sorted.length / 2) - 1], sorted[Math.floor(sorted.length / 2)]]
  return (low + high) / 2
}
