// The one way a tree is removed.
import { expect, test } from 'claude-code/testing'
import { makeScope } from '../mod/events/session.ts'
import { removeTree } from '../mod/io/remove-tree.ts'
import { notYetTexts } from '../mod/text/not-yet.ts'
import { makeCaller, me, run, worked } from './caller.ts'

test('every tree is kept yet, and the answer says so', async () => {
  const { $ } = makeCaller(worked(me))
  expect(
    await removeTree(
      $,
      await makeScope($, run),
      { agentId: 'a7', path: '/trees/one', branch: 'till', commit: null },
      'landed',
    ),
  ).toEqual({ kind: 'kept', why: notYetTexts.step })
})
