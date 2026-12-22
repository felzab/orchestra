// The trees orchestra makes itself.
import { expect, test } from 'claude-code/testing'
import { makeScope } from '../mod/events/session.ts'
import { makeTree, remakeTree } from '../mod/io/tree-fallback.ts'
import { makeCaller, me, run, worked } from './caller.ts'

const agent = { name: 'S1-BUILD', session: 'shop-1', state: 'reported', report: null } as const

test('no tree is made by orchestra itself yet', async () => {
  const { $ } = makeCaller(worked(me))
  const scope = await makeScope($, run)
  expect([await makeTree($, scope, 'a7'), await remakeTree($, scope, agent)]).toEqual([null, null])
})
