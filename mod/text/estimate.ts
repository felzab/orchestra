// What the coordinator or the person reads of a forecast.
import type { Job } from '../core/jobs.ts'

/** What the agents on each job do, as several of them do it. One of them takes an s behind the first word. */
const does: Readonly<Record<Job, string>> = {
  build: 'build',
  fix: 'repair',
  research: 'look things up',
  exercise: 'use the result',
  proof: 'run the proofs',
  measure: 'measure',
  'review-proof': 'check the proofs',
  'check-finding': 'check a finding',
  'review-code': 'read the code',
  'review-words': 'read the texts',
  'review-intent': 'compare the result with the request',
  'read-plan': 'read the plan',
}
/** A job this release does not know, as a record may name one, stands as it is. */
const isKnown = (job: string): job is Job => Object.hasOwn(does, job)
const doing = (job: string, count: number): string => {
  const words = isKnown(job) ? does[job] : `have the job ${job}`
  return count === 1 ? words.replace(/^have/, 'has').replace(/^(?!has)\w+/, '$&s') : words
}

const agents = (count: number): string => (count === 1 ? '1 agent' : `${String(count)} agents`)

const figure = (points: number, decimals: number): string => String(Number(points.toFixed(decimals)))

/** How the week's share of so many agents is named. `points` are those measured for each. */
const share = (count: number, points: number): string => `about ${figure(count * points, 1)} % of the week`

const span = (minutes: number): string => {
  if (minutes < 60) return minutes === 1 ? '1 minute' : `${String(minutes)} minutes`
  const rest = minutes % 60
  return `${String(Math.floor(minutes / 60))} h${rest === 0 ? '' : ` ${String(rest)} min`}`
}

/** An entry of the field `agents`: how many agents the coordinator expects in a session. */
export interface Expected {
  readonly session: string
  readonly count: number
}

/** What an account pays in: the points of the week measured for each agent, or the model each one runs on. */
export type Paid =
  { readonly kind: 'share'; readonly points: number | null } | { readonly kind: 'use'; readonly model: string }

const noEnd = 'There is no measured figure yet of when the work ends'

export const estimateTexts = {
  unknownSession: (names: readonly string[], known: readonly string[]): string =>
    `The plan holds no session named ${names.map((name) => JSON.stringify(name)).join(', ')}. ` +
    (known.length === 0
      ? 'It holds none yet: enter each one with "plan" first.'
      : `Its sessions: ${known.join(', ')}.`),

  noItem: `${noEnd}, since the plan has no item for this session.`,
  noSession: `${noEnd}, since no session of the work is open.`,
  /** `jobs` are those on which no agent of the work has reported. */
  notMeasured: (jobs: readonly string[]): string =>
    `${noEnd}, since no agent of this work has reported yet that ${jobs.map((job) => doing(job, 1)).join(' or that ')}.`,
  /** `at` is the moment as orchestra's files hold it, in the time of this computer. */
  ends: (at: string, minutes: number): string =>
    `The last agent of this session is done at about ${at.slice(11, 16)} on ${at.slice(0, 10)}, ` +
    `${minutes === 0 ? 'any moment now' : `in ${span(minutes)}`}, ` +
    'by the measured minutes of each job. Repairs and the time between two agents are not in it.',
  /** That the person's own stop or the week holds new agents, and what lets them start. Nothing can go on past 100. */
  noEndNow: (isStopped: boolean): string =>
    'There is no end to tell now: ' +
    (isStopped
      ? 'the person stopped the work, and no new agent starts until they go on, by typing `/orchestra:start` or by saying so.'
      : 'the weekly stop holds new agents back. Once the week has begun anew, a message of the person lets the work go on. ' +
        'Before that they can say "run to the limit", as long as less than 100 % of the week is used.'),
  /**
   * In place of `ends`, where the person's own stop or the week holds new agents. `minutes` is `null` where the level calls
   * for none and one waits all the same, as for a repair.
   */
  held: (minutes: number | null, isStopped: boolean): string =>
    `${estimateTexts.noEndNow(isStopped)} ` +
    (minutes === null
      ? 'A repair or another start waits for that, and no figure holds its time.'
      : `From then on the agents still needed take ${span(minutes)}, repairs not counted.`),
  nothingLeft: 'Every agent this session needs has reported.',
  lastOnes: 'No further agent starts after those at work now.',
  toCome: (jobs: readonly Job[], paid: Paid): string => {
    const model = paid.kind === 'use' ? `, on ${paid.model}` : ''
    const each = [...new Set(jobs)].map((job) => {
      const count = jobs.filter((one) => one === job).length
      return `${String(count)} that ${doing(job, count)}${model}`
    })
    const listed = `Still to come: ${agents(jobs.length)} (${each.join(model === '' ? ', ' : '; ')}).`
    if (paid.kind === 'use') return listed
    if (paid.points === null) return `${listed} There is no measured figure yet of their share of the week.`
    return (
      `${listed} They take ${share(jobs.length, paid.points)}. ` +
      `Each agent has taken about ${figure(paid.points, 2)} % so far.`
    )
  },
  expected: (sessions: readonly Expected[], paid: Paid): string =>
    [
      ...sessions.map(({ session, count }) => {
        const said = `- ${session}: ${agents(count)}`
        if (paid.kind === 'use') return `${said} on ${paid.model}`
        return paid.points === null ? said : `${said}, ${share(count, paid.points)}`
      }),
      ...(paid.kind === 'share' && paid.points === null
        ? ['There is no measured figure yet of their share of the week.']
        : []),
    ].join('\n'),
}

/** The names of the steps, as the stored report of a fault gives them. */
export const estimateSteps = {
  noteWeek: "write the week's share into the log",
}
