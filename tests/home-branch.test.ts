// Whether sessions work on the folder's one branch.
import { expect, test } from 'claude-code/testing'
import { makeScope } from '../mod/events/session.ts'
import { isHomeBranch } from '../mod/io/home-branch.ts'
import { makeCaller, me, run, worked } from './caller.ts'

test('no folder is known as one that orchestra set up yet', async () => {
  const { $ } = makeCaller(worked(me))
  expect(await isHomeBranch($, await makeScope($, run))).toEqual(false)
})
