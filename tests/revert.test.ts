// The commit that takes a landing back.
import { expect, test } from 'claude-code/testing'
import { makeScope } from '../mod/events/session.ts'
import { revert } from '../mod/io/revert.ts'
import { notYetTexts } from '../mod/text/not-yet.ts'
import { makeCaller, me, run, worked } from './caller.ts'

test('nothing is taken back yet, and the answer says so', async () => {
  const { $ } = makeCaller(worked(me))
  expect(await revert($, await makeScope($, run), '0a1b2c3')).toEqual({ kind: 'stops', text: notYetTexts.step })
})
