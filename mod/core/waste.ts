// The signs that a session takes more than it needs, from figures the program took itself.
import { type CheckRun, wasteTexts } from '../text/savings.ts'
import type { DueFacts } from './due.ts'
import { longestRound, toCome } from './forecast.ts'
import type { Job } from './jobs.ts'
import { atWork } from './likely.ts'
import { isPlanning } from './names.ts'
import { comesFromLedger } from './readers.ts'
import { type Helper, isOfKind, type LogFields, type LogLine, type Session, type Work } from './records.ts'
import { openParts, partsOfSession } from './savings.ts'
import { readSource } from './sources.ts'

/** A sign for whoever asked to note in the log, and to say where it has a sentence. */
export type WasteSign = Pick<LogFields<'waste'>, 'sign' | 'job' | 'parts'> & { readonly sentence: string | null }

export type WasteFacts = Pick<DueFacts, 'session' | 'plan' | 'helpers' | 'log'> & {
  readonly work: Pick<Work, 'name' | 'kind' | 'sessions'> | null
}

/** One that reads or checks is left out, since its order is not to be cut for what it takes. The level calls for no others. */
const makingJobs: readonly Job[] = ['build', 'research']

/** So many agents of a job have reported, and so many are still called for, before what they take is a sign. */
const fewest = 5
/** So many figures on each side, so that no single agent decides. */
const fewestFigures = 3
const tooMany = 2
/** By this the parts a session builds grow before the plan is looked at again. */
const growth = 1.5

/** The signs that the log does not hold yet, each once in a session. */
export function findWaste(facts: WasteFacts): readonly WasteSign[] {
  const { work, plan, session, helpers, log } = facts
  if (work === null || plan === null || log === null) return []
  const parts = partsOfSession(plan, work.kind, session.name)
  if (parts.length === 0) return []
  const noted = log.filter((line) => isOfKind(line, 'waste')).filter((line) => line.session === session.name)
  const named = noted.map(({ job }) => job)
  const dear = makingJobs.flatMap((job) => {
    const sentence = named.includes(job) ? null : dearSentence(job, facts)
    return sentence === null ? [] : [{ sign: 'dear' as const, job, parts: parts.length, sentence }]
  })

  const before = noted.findLast(({ sign }) => sign !== 'dear')?.parts
  if (before === undefined) return [...dear, { sign: 'firstLook', job: null, parts: parts.length, sentence: null }]
  if (parts.length < before * growth) return dear
  const known = new Map((plan.requirements ?? []).map((one) => [one.id, one]))
  const isDerived = (id: string): boolean => {
    const source = readSource(known.get(id)?.source ?? '')
    return source !== null && source.sentences.length + source.rulings.length === 0
  }
  // One that comes from the ledger alone is a repair by its own word.
  const isAsked = (ids: readonly string[]): boolean =>
    ids.length > 0 && ids.every(isDerived) && !ids.every((id) => comesFromLedger(known.get(id)))
  const derived = openParts(plan, { work, session, helpers, log })
    .filter(({ requirements }) => isAsked(requirements))
    .map(({ id }) => id)
  const sentence = derived.length === 0 ? null : wasteTexts.grown(before, parts.length, derived)
  return [...dear, { sign: 'grown', job: null, parts: parts.length, sentence }]
}

/** What an agent of this job takes now against one of the session before, where that is a sign, or `null`. */
function dearSentence(job: Job, { work, plan, session, helpers, log }: WasteFacts): string | null {
  if (work === null || log === null) return null
  const isReported = (one: Helper): boolean => one.job === job && one.report !== null
  const all = helpers.filter((one) => one.session === session.name && isReported(one))
  // Those still to come are like the one that went out last.
  const newest = all.reduce<Helper | null>((last, one) => (last !== null && begunAt(last) > begunAt(one) ? last : one), null)
  if (newest === null) return null
  const own = all.filter((one) => isAlike(one, newest))
  const calls = toCome({ kind: work.kind, plan, session, helpers })?.filter((one) => one.job === job).length ?? 0
  if (own.length < fewest || calls < fewest) return null
  const last = sessionBefore(work, session)
  const earlier = helpers.filter((one) => one.session === last?.name && isReported(one) && isAlike(one, newest))
  const minutes = ratioOf(middle(minutesOf(own, log), fewestFigures), middle(minutesOf(earlier, log), fewestFigures))
  const use = ratioOf(middle(usesOf(own), fewestFigures), middle(usesOf(earlier), fewestFigures))
  return minutes === null && use === null ? null : wasteTexts.dear(job, { minutes, use }, calls)
}

/**
 * The first and the last run in this session of a command of the project's own check, or `null` where none passed twice. A
 * run that failed can have ended early. Of several commands it is the one that takes longest now.
 */
export function checkRuns(
  session: string,
  helpers: readonly Helper[],
  log: readonly LogLine[],
): { readonly command: string; readonly first: CheckRun; readonly last: CheckRun } | null {
  const own = helpers.filter((one) => one.session === session)
  const runs = log.flatMap((line) => {
    if (!isOfKind(line, 'gateRan') || line.session !== session) return []
    // The line is written once all of them ran.
    const whole = line.commands.reduce((sum, { seconds }) => sum + seconds, 0)
    const agents = atWork(own, log, Date.parse(line.at) - (whole / 2) * 1000)
    return line.commands.flatMap(({ command, exitCode, seconds }) => (exitCode === 0 ? [{ command, seconds, agents }] : []))
  })
  const pairs = [...new Set(runs.map(({ command }) => command))].flatMap((command) => {
    const [first, ...later] = runs.filter((one) => one.command === command)
    const last = later.at(-1)
    return first === undefined || last === undefined ? [] : [{ command, first, last }]
  })
  return pairs.toSorted((one, other) => other.last.seconds - one.last.seconds)[0] ?? null
}

/** The session before this one, but one that planned the work, whose agents wrote documents. */
export function sessionBefore({ name: work, sessions }: Pick<Work, 'name' | 'sessions'>, { name }: Pick<Session, 'name'>): Session | null {
  const before = sessions.slice(0, Math.max(0, sessions.findIndex((one) => one.name === name)))
  return before.findLast((one) => !isPlanning({ name: work, kind: 'plan' }, one.name)) ?? null
}

const begunAt = ({ dispatchedAt = '' }: Helper): number => Date.parse(dispatchedAt)

/** Whether two agents ran on the same model with the same effort, without which neither figure compares. */
export const isAlike = (one: Helper, other: Helper): boolean => one.model === other.model && one.effort === other.effort

/** The minutes from the start of each to its first report, where the log holds it and no night. A later round is a repair. */
export function minutesOf(some: readonly Helper[], log: readonly LogLine[]): readonly number[] {
  return some.flatMap((one) => {
    const report = log.find(({ kind, agent, round }) => kind === 'reported' && agent === one.name && round === 1)
    if (report === undefined || one.dispatchedAt === undefined) return []
    const minutes = (Date.parse(report.at) - begunAt(one)) / 60_000
    return minutes > longestRound ? [] : [minutes]
  })
}

/** What each took. A record holds none where Claude Code named no figure. */
export const usesOf = (some: readonly Helper[]): readonly number[] => some.flatMap(({ use }) => use ?? [])

/** The middle one, or of an even number the mean of the two there, or `undefined` where there are fewer than `fewest`. */
export function middle(figures: readonly number[], fewest: number): number | undefined {
  if (figures.length < fewest) return undefined
  const sorted = figures.toSorted((one, other) => one - other)
  const [low, high] = [sorted[Math.ceil(sorted.length / 2) - 1], sorted[Math.floor(sorted.length / 2)]]
  return low === undefined || high === undefined ? undefined : (low + high) / 2
}

/** How many times as much, where that is too much. */
function ratioOf(now: number | undefined, before: number | undefined): number | null {
  if (now === undefined || before === undefined || before <= 0) return null
  return now >= before * tooMany ? now / before : null
}
