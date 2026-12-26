import { expect, test } from 'claude-code/testing'
import { findJob, jobs } from '../mod/core/jobs.ts'

/** Each job with its type, as the specification gives them. */
const expected = [
  ['build', 'writer'],
  ['fix', 'writer'],
  ['research', 'runner'],
  ['exercise', 'runner'],
  ['proof', 'runner'],
  ['measure', 'runner'],
  ['review-proof', 'runner'],
  ['check-finding', 'runner'],
  ['review-code', 'reviewer'],
  ['review-words', 'reviewer'],
  ['review-intent', 'reviewer'],
  ['read-plan', 'reviewer'],
  ['check', 'runner'],
] as const

test('there are thirteen jobs, each given to its type of agent', () => {
  expect(jobs.map((job) => findJob(job))).toEqual(expected.map(([job, type]) => ({ kind: 'job', job, type })))
})

test('a name that is no job, a member of every object among them, is known as none', () => {
  for (const name of ['Build', 'build ', 'toString']) expect(findJob(name)).toEqual({ kind: 'unknown' })
})
