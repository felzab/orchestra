// The branch of a session.
import { expect, test } from 'claude-code/testing'
import { makeScope } from '../mod/events/session.ts'
import { baseOf, cutBranch } from '../mod/io/session-cut.ts'
import { makeCaller, me, run, worked } from './caller.ts'

test('no branch is made yet, and the session goes on without one', async () => {
  const { $ } = makeCaller(worked(me))
  const scope = await makeScope($, run)
  expect(await baseOf($, scope, null)).toBe(null)
  expect(await cutBranch($, scope, 'shop-1', null)).toEqual({
    kind: 'goes',
    said: [],
    branch: null,
    base: null,
    isOurs: false,
  })
})
