// The work of agents that is neither landed nor discarded.
import { expect, test } from 'claude-code/testing'
import { makeScope } from '../mod/events/session.ts'
import { unlandedWork } from '../mod/io/unlanded.ts'
import { makeCaller, me, run, worked } from './caller.ts'

test('no work is named as unlanded yet', async () => {
  const { $ } = makeCaller(worked(me))
  expect(await unlandedWork($, await makeScope($, run), 'shop')).toEqual([])
})
