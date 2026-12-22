import { expect, test } from 'claude-code/testing'
import { makeScope } from '../mod/events/session.ts'
import { holdsWorkBack, isWeekHeld } from '../mod/io/week-held.ts'
import { makeCaller, run } from './caller.ts'

test('no new work is held back by the week', async () => {
  const { $ } = makeCaller()
  const scope = await makeScope($, run)
  expect([await isWeekHeld($, scope), await holdsWorkBack($, scope)]).toEqual([false, false])
})
