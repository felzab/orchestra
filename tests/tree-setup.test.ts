// What the set-up of a tree left there, and what changed in the tree beyond it.
import { expect, test } from 'claude-code/testing'
import { makeScope } from '../mod/events/session.ts'
import { changedBeyondSetUp, leftBySetUp, setUpTree } from '../mod/io/tree-setup.ts'
import { makeCaller, me, run, worked } from './caller.ts'

const tree = { agentId: 'a7', path: '/trees/one', branch: 'till', commit: null }

test('a tree is set up by no command yet', async () => {
  const { $ } = makeCaller(worked(me))
  expect(await setUpTree($, await makeScope($, run), tree)).toEqual({ kind: 'none' })
})

test('no set-up runs yet, so it left nothing', async () => {
  const { $ } = makeCaller(worked(me))
  expect(await leftBySetUp($, await makeScope($, run), 'a7')).toEqual({ files: [] })
})

test('no change beyond the set-up is named yet', async () => {
  const { $ } = makeCaller(worked(me))
  expect(await changedBeyondSetUp($, await makeScope($, run), tree)).toEqual([])
})
