// What goes once an agent's work has landed.
import { expect, test } from 'claude-code/testing'
import { clearLanded } from '../mod/io/after-landing.ts'
import { notYetTexts } from '../mod/text/not-yet.ts'
import { landingOf, makeCaller, me, worked } from './caller.ts'

test('nothing is removed after a landing yet, and the answer says so', async () => {
  const { $ } = makeCaller(worked(me))
  const landing = await landingOf($)
  expect(await clearLanded($, landing)).toEqual({ kind: 'stops', text: notYetTexts.step })
})
