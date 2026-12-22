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

const twelve = expected.map(([job]) => job)

for (const [job, type] of expected) {
  test(`${job} is given to the ${type}`, () => {
    expect(findJob(job)).toEqual({ kind: 'job', job, type })
  })
}

for (const name of ['review', 'Build', 'build ', '', 'toString', 'constructor']) {
  test(`${JSON.stringify(name)} is no job, and the answer names the twelve`, () => {
    expect(findJob(name)).toEqual({ kind: 'unknown', jobs: twelve })
  })
}

test('the list of jobs is the twelve', () => {
  expect(jobs).toEqual(twelve)
})

test('each job has the word of its agent, and none is "runner"', () => {
  expect(jobs.map((job) => [job, jobWord(job)])).toEqual(expected.map(([job, , word]) => [job, word]))
  expect(jobs.filter((job) => /runner/i.test(jobWord(job)))).toEqual([])
})
