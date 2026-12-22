import { expect, test } from 'claude-code/testing'
import { findJob, jobWord, jobs } from '../mod/core/jobs.ts'

/** Each job with its type and the word a person reads for it, as the specification gives them. */
const expected = [
  ['build', 'writer', 'writer'],
  ['fix', 'writer', 'writer'],
  ['research', 'runner', 'researcher'],
  ['exercise', 'runner', 'tester'],
  ['proof', 'runner', 'tester'],
  ['measure', 'runner', 'tester'],
  ['review-proof', 'runner', 'tester'],
  ['check-finding', 'runner', 'tester'],
  ['review-code', 'reviewer', 'reviewer'],
  ['review-words', 'reviewer', 'reviewer'],
  ['review-intent', 'reviewer', 'reviewer'],
  ['read-plan', 'reviewer', 'reviewer'],
] as const

test('there are twelve jobs, each given to its type of agent, with the word a person reads for it', () => {
  expect(jobs.map((job) => [findJob(job), jobWord(job)])).toEqual(
    expected.map(([job, type, word]) => [{ kind: 'job', job, type }, word]),
  )
})

test('a name that is no job, a member of every object among them, is answered with the list of the jobs', () => {
  for (const name of ['Build', 'build ', 'toString']) expect(findJob(name)).toEqual({ kind: 'unknown', jobs })
})
