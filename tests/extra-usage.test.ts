import { expect, test } from 'claude-code/testing'
import type { Call } from '../mod/core/types.ts'
import { makeScope } from '../mod/events/session.ts'
import { askCredits } from '../mod/io/extra-usage.ts'
import { makeCaller, run } from './caller.ts'

test('nothing is said of usage credits', async () => {
  const { $ } = makeCaller()
  const call: Call = {
    ...(await makeScope($, run)),
    input: {},
    caller: 'coordinator',
    agentId: null,
    origin: null,
    isTyped: false,
    notes: [],
  }
  expect(await askCredits($, call)).toBeNull()
})
