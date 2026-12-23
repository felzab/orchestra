// The signs that a session takes more than it needs, from figures the program took itself.
import { wasteTexts } from '../text/savings.ts'
import type { DueFacts } from './due.ts'
import { minutesByJob, toCome } from './forecast.ts'
import type { Job } from './jobs.ts'
import { partsOf } from './readers.ts'
import { hasNothingLeft } from './ready.ts'
import { type Helper, isOfKind, type LogFields, type Session, type Work } from './records.ts'
import { readSource } from './sources.ts'

/** A sign for whoever asked to note in the log, and to say where it has a sentence. */
export type WasteSign = Pick<LogFields<'waste'>, 'sign' | 'job' | 'parts'> & { readonly sentence: string | null }

export type WasteFacts = Pick<DueFacts, 'work' | 'session' | 'plan' | 'helpers' | 'log'>

/** One that reads or checks is left out, since its order is not to be cut for what it takes. The level calls for no others. */
const makingJobs: readonly Job[] = ['build', 'research']

/** So many agents of a job have reported, and so many are still called for, before what they take is a sign. */
const fewest = 5
const tooMany = 2
/** By this the parts of a plan grow before it is looked at again. */
const growth = 1.5

/** The signs that the log does not hold yet, each once in a session. */
export function findWaste(facts: WasteFacts): readonly WasteSign[] {
  const { work, plan, session, log } = facts
  if (work === null || plan === null || log === null) return []
  const parts = partsOf(plan, work.kind)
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
  const derived = parts
    .filter((part) => part.landed === undefined && !hasNothingLeft(part, plan, [session.name]))
    .filter(({ requirements }) => requirements.length > 0 && requirements.every(isDerived))
    .map(({ id }) => id)
  const sentence = derived.length === 0 ? null : wasteTexts.grown(before, parts.length, derived)
  return [...dear, { sign: 'grown', job: null, parts: parts.length, sentence }]
}

/** What an agent of this job takes now against one of the session before, where that is a sign, or `null`. */
function dearSentence(job: Job, { work, plan, session, helpers, log }: WasteFacts): string | null {
  if (work === null || log === null) return null
  const isReported = (one: Helper): boolean => one.job === job && one.report !== null
  const own = helpers.filter((one) => one.session === session.name && isReported(one))
  const calls = toCome({ kind: work.kind, plan, session, helpers })?.filter((one) => one.job === job).length ?? 0
  if (own.length < fewest || calls < fewest) return null
  const last = sessionBefore(work, session)
  const earlier = helpers.filter((one) => one.session === last?.name && isReported(one))
  const minutesOf = (some: readonly Helper[]) => minutesByJob(some, log, session.name).get(job)
  const minutes = ratioOf(minutesOf(own), minutesOf(earlier))
  const use = ratioOf(meanUse(own), meanUse(earlier))
  return minutes === null && use === null ? null : wasteTexts.dear(job, { minutes, use }, calls)
}

export const sessionBefore = ({ sessions }: Pick<Work, 'sessions'>, { name }: Pick<Session, 'name'>): Session | undefined =>
  sessions[sessions.findIndex((one) => one.name === name) - 1]

/** The mean of those whose record holds it. One of an earlier orchestra holds none. */
export function meanUse(some: readonly Helper[]): number | undefined {
  const uses = some.flatMap(({ use }) => use ?? [])
  return uses.length === 0 ? undefined : uses.reduce((sum, one) => sum + one, 0) / uses.length
}

/** How many times as much, where that is too much. */
function ratioOf(now: number | undefined, before: number | undefined): number | null {
  if (now === undefined || before === undefined || before <= 0) return null
  return now >= before * tooMany ? now / before : null
}
