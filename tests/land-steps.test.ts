// The project's own steps of a landing.
import { expect, test } from 'claude-code/testing'
import { runSteps } from '../mod/io/land-steps.ts'
import { notYetTexts } from '../mod/text/not-yet.ts'
import { landingOf, makeCaller, me, worked } from './caller.ts'

test('no step runs yet, and the answer says so', async () => {
  const { $ } = makeCaller(worked(me))
  const landing = await landingOf($)
  expect(await runSteps($, landing)).toEqual({ kind: 'stops', text: notYetTexts.step })
})
