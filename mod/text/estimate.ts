// What the coordinator or the person reads of a forecast.
import type { Job } from '../core/jobs.ts'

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

export const estimateTexts = {
  unknownSession: (names: readonly string[], known: readonly string[]): string =>
    `The plan holds no session named ${names.map((name) => JSON.stringify(name)).join(', ')}. ` +
    (known.length === 0
      ? 'It holds none yet: enter each one with "plan" first.'
      : `Its sessions: ${known.join(', ')}.`),

  /** `jobs` are those nobody has measured, where it is they that are missing. */
  notMeasured: (jobs: readonly Job[]): string =>
    jobs.length === 0
      ? 'There is no measured figure yet.'
      : 'There is no measured figure yet of when the work ends, since no agent on this job has reported in this work: ' +
        `${jobs.join(', ')}.`,
  /** `at` is the moment as orchestra's files hold it, in the time of this computer. */
  ends: (at: string, minutes: number): string =>
    `The last agent of this session is done at about ${at.slice(11, 16)} on ${at.slice(0, 10)}, ` +
    `${minutes === 0 ? 'any moment now' : `in ${span(minutes)}`}, ` +
    'by the measured minutes of each job. Repairs and the time between two agents are not in it.',
  nothingLeft: 'Every agent this session needs has reported.',
  lastOnes: 'No agent is still to come.',
  toCome: (jobs: readonly Job[], paid: Paid): string => {
    const model = paid.kind === 'use' ? ` on ${paid.model}` : ''
    const each = [...new Set(jobs)].map(
      (job) => `${String(jobs.filter((one) => one === job).length)} ${job}${model}`,
    )
    const listed = `Still to come: ${agents(jobs.length)} (${each.join(', ')}).`
    if (paid.kind === 'use') return listed
    if (paid.points === null) return `${listed} There is no measured figure yet of their share of the week.`
    return `${listed} They take ${share(jobs.length, paid.points)}, at ${figure(paid.points, 2)} measured for each.`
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
