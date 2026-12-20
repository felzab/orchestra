import { expect, test } from 'claude-code/testing'
import type { Layers } from '../mod/core/config.ts'
import type { JsonObject } from '../mod/core/types.ts'
import { modelOf } from '../mod/core/model.ts'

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
