// The jobs an agent of orchestra's is given, and the type of agent each one gets. A job's page under `jobs/` bears its
// name; where that page is not in the tree yet, the job is briefed without one, so a page is added with no change here.
import { agentTexts } from '../text/agents.ts'

/** Orchestra's three agent types, each a definition in `agents/`. */
export type AgentType = 'writer' | 'runner' | 'reviewer'

/** Each job and its type, in the order a list of the jobs names them. */
const table = {
  build: 'writer',
  fix: 'writer',
  research: 'runner',
  exercise: 'runner',
  proof: 'runner',
  measure: 'runner',
  'review-proof': 'runner',
  // A finding's proof can be a command, and a reviewer holds no shell.
  'check-finding': 'runner',
  'review-code': 'reviewer',
  'review-words': 'reviewer',
  'review-intent': 'reviewer',
  'read-plan': 'reviewer',
} as const satisfies Readonly<Record<string, AgentType>>

export type Job = keyof typeof table

/** The twelve jobs, in the table's order. */
export const jobs = Object.keys(table) as readonly Job[]

/** A job's name as given, which is the job with its type, or no job, with the list of those there are. */
export type JobFound =
  | { readonly kind: 'job'; readonly job: Job; readonly type: AgentType }
  | { readonly kind: 'unknown'; readonly jobs: readonly Job[] }

export function findJob(name: string): JobFound {
  const isJob = (one: string): one is Job => Object.hasOwn(table, one)
  return isJob(name) ? { kind: 'job', job: name, type: typeOf(name) } : { kind: 'unknown', jobs }
}

export function typeOf(job: Job): AgentType {
  return table[job]
}

/**
 * Whether an agent of this job changes files, and so works in a tree of its own where the project's folder has git: a
 * writer, and a runner on any job but `research`.
 */
export function getsTree(job: Job): boolean {
  const type = typeOf(job)
  return type === 'writer' || (type === 'runner' && job !== 'research')
}

/** The word a person reads for an agent of this job. */
export function jobWord(job: Job): string {
  const type = typeOf(job)
  if (type === 'runner') return job === 'research' ? agentTexts.researcher : agentTexts.tester
  return agentTexts[type]
}
