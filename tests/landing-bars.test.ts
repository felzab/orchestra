// What bars a landing.
import { expect, test } from 'claude-code/testing'
import { makeScope } from '../mod/events/session.ts'
import { barOf } from '../mod/io/landing-bars.ts'
import { notYetTexts } from '../mod/text/not-yet.ts'
import { makeCaller, me, run, worked } from './caller.ts'

test('every landing is barred yet, and the answer says so', async () => {
  const { $ } = makeCaller(worked(me))
  expect(await barOf($, await makeScope($, run))).toEqual({ kind: 'stops', text: notYetTexts.step })
})
