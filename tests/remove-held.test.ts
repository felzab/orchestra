// The files that name a removed work's folder.
import { expect, test } from 'claude-code/testing'
import { makeScope } from '../mod/events/session.ts'
import { takeHeld } from '../mod/io/remove-held.ts'
import { notYetTexts } from '../mod/text/not-yet.ts'
import { makeCaller, me, run, worked } from './caller.ts'

test('no such file is deleted yet, and the answer says so', async () => {
  const engine = makeCaller(worked(me))
  const before = [...engine.files]
  expect(await takeHeld(engine.$, await makeScope(engine.$, run), 'shop')).toEqual({
    kind: 'stops',
    text: notYetTexts.step,
  })
  expect([...engine.files]).toEqual(before)
})
