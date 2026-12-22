// The two merges of a landing.
import { expect, test } from 'claude-code/testing'
import { mergeInTree, mergeLast } from '../mod/io/merge.ts'
import { notYetTexts } from '../mod/text/not-yet.ts'
import { landingOf, makeCaller, me, worked } from './caller.ts'

test('nothing is merged yet, and the answer says so', async () => {
  const { $ } = makeCaller(worked(me))
  const landing = await landingOf($)
  expect(await mergeInTree($, landing)).toEqual({ kind: 'stops', text: notYetTexts.step })
  expect(await mergeLast($, landing)).toEqual({ kind: 'stops', text: notYetTexts.step })
})
