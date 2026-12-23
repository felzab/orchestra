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

test("an agent runs on the person's agentModel, else on opus, at high, whatever a project's file holds", () => {
  for (const [person, project, model] of [
    [{}, {}, 'opus'],
    [{ agentModel: 'fable' }, {}, 'fable'],
    [{}, { agentModel: 'haiku' }, 'opus'],
    [{ agentModel: 'sonnet' }, { agentModel: 'haiku' }, 'sonnet'],
  ] as const) {
    expect(modelOf(layers(person, project))).toEqual({ model, effort: 'high' })
  }
})
