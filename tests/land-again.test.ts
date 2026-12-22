// A landing that was cut short.
import { expect, test } from 'claude-code/testing'
import { findOpenLanding } from '../mod/io/land-again.ts'
import { notYetTexts } from '../mod/text/not-yet.ts'
import { landingOf, makeCaller, me, worked } from './caller.ts'

test('no open landing is looked for yet, and the answer says so', async () => {
  const { $ } = makeCaller(worked(me))
  const landing = await landingOf($)
  expect(await findOpenLanding($, landing)).toEqual({ kind: 'stops', text: notYetTexts.step })
})
