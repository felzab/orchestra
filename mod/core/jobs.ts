// The jobs an agent of orchestra's is given, and the type of agent each one gets. A job's page under `jobs/` bears its
// name; where that page is not in the tree yet, the job is briefed without one, so a page is added with no change here.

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
  // All of a work without a plan, once it is done.
  check: 'runner',
} as const satisfies Readonly<Record<string, AgentType>>

export type Job = keyof typeof table

/** Claude Code's own general agent, by its name and where a call names no type. */
export const plainTypes: readonly unknown[] = ['general-purpose', undefined, '']

/**
 * What the call of an agent on this job names. Whoever checks a work without a plan starts as Claude Code's own agent, with
 * no definition and no page of orchestra's: with them the same order found 3.3 of six known faults, and without them 4.0.
 * To the program they are a runner all the same.
 */
export const calledAs = (job: Job): string => (job === 'check' ? 'general-purpose' : `orchestra:${typeOf(job)}`)

/** The thirteen jobs, in the table's order. */
export const jobs = Object.keys(table) as readonly Job[]

/** A job's name as given, which is the job with its type, or no job. */
export type JobFound =
  { readonly kind: 'job'; readonly job: Job; readonly type: AgentType } | { readonly kind: 'unknown' }

export function findJob(name: string): JobFound {
  const isJob = (one: string): one is Job => Object.hasOwn(table, one)
  return isJob(name) ? { kind: 'job', job: name, type: typeOf(name) } : { kind: 'unknown' }
}

export function typeOf(job: Job): AgentType {
  return table[job]
}

/** Whether this name is a job of a writer's. */
export function isWriter(job: string): boolean {
  const found = findJob(job)
  return found.kind === 'job' && found.type === 'writer'
}

/**
 * Whether an agent of this job changes files, and so works in a tree of its own where the project's folder has git: a
 * writer, and a runner on any job but `research`.
 */
export function getsTree(job: Job): boolean {
  const type = typeOf(job)
  return type === 'writer' || (type === 'runner' && job !== 'research')
}
