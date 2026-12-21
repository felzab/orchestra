import { expect, test } from 'claude-code/testing'
import type { Layers } from '../mod/core/config.ts'
import { jobs } from '../mod/core/jobs.ts'
import type { JsonObject } from '../mod/core/types.ts'
import { modelOf, strongestAllows } from '../mod/core/model.ts'

const layers = (person: JsonObject, project: JsonObject = {}): Layers => ({
  session: 'shop-1',
  rulings: [],
  project,
  person,
  defaultBranch: 'main',
})

test('with nothing set an agent runs on opus at high', () => {
  expect(modelOf(layers({}), false)).toEqual({ model: 'opus', effort: 'high' })
})

test("the person's agentModel names the model, at high", () => {
  expect(modelOf(layers({ agentModel: 'sonnet' }), false)).toEqual({ model: 'sonnet', effort: 'high' })
})

test('fable named by the person is used as named, with strongestModelFor at nothing', () => {
  const person = { agentModel: 'fable', strongestModelFor: 'nothing' }
  expect(modelOf(layers(person), false)).toEqual({ model: 'fable', effort: 'high' })
})

test('an order for the strongest model runs on fable whatever the agentModel, at high', () => {
  expect(modelOf(layers({ agentModel: 'haiku' }), true)).toEqual({ model: 'fable', effort: 'high' })
})

test("a project's file that holds agentModel changes nothing", () => {
  expect(modelOf(layers({}, { agentModel: 'haiku' }), false)).toEqual({ model: 'opus', effort: 'high' })
  expect(modelOf(layers({ agentModel: 'sonnet' }, { agentModel: 'haiku' }), false)).toEqual({
    model: 'sonnet',
    effort: 'high',
  })
})

test("strongestModelFor allows a plan session's build and fix, and with the riskiest review the four review- jobs", () => {
  // Each value against a plan session's build, a build in a session of the planned work, a review of code and research.
  const cases = [
    [true, 'build'],
    [false, 'build'],
    [false, 'review-code'],
    [false, 'research'],
  ] as const
  const answers = (value: string) =>
    cases.map(([isPlanSession, job]) => strongestAllows(layers({ strongestModelFor: value }), job, isPlanSession))
  expect(answers('nothing')).toEqual([false, false, false, false])
  expect(answers('plans-and-designs')).toEqual([true, false, false, false])
  expect(answers('plans-designs-and-riskiest-review')).toEqual([true, false, true, false])
  const riskiest = layers({ strongestModelFor: 'plans-designs-and-riskiest-review' })
  const reviews = jobs.filter((job) => strongestAllows(riskiest, job, false))
  expect([...reviews].sort()).toEqual(['review-code', 'review-intent', 'review-proof', 'review-words'])
  expect(strongestAllows(layers({ strongestModelFor: 'plans-and-designs' }), 'fix', true)).toBe(true)
  expect(strongestAllows(layers({}), 'build', true)).toBe(false)
})

test("a project's file that holds strongestModelFor allows nothing", () => {
  expect(strongestAllows(layers({}, { strongestModelFor: 'plans-designs-and-riskiest-review' }), 'build', true)).toBe(
    false,
  )
})
