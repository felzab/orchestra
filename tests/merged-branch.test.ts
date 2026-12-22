// The branch of an ended session.
import { expect, test } from 'claude-code/testing'
import { makeScope } from '../mod/events/session.ts'
import { settleBranch } from '../mod/io/merged-branch.ts'
import { makeCaller, me, run, worked } from './caller.ts'

test('no branch is deleted yet, and none is named', async () => {
  const { $ } = makeCaller(worked(me))
  expect(await settleBranch($, await makeScope($, run), { work: 'shop', name: 'shop-1' })).toEqual(null)
})
