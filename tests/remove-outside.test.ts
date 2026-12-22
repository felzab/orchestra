// What orchestra left outside its own folders.
import { expect, test } from 'claude-code/testing'
import { makeScope } from '../mod/events/session.ts'
import { listOutside, takeOutside } from '../mod/io/remove-outside.ts'
import { makeCaller, me, run, worked } from './caller.ts'

test('nothing outside is listed or taken away yet', async () => {
  const { $ } = makeCaller(worked(me))
  const scope = await makeScope($, run)
  expect([await listOutside($, scope, 'shop'), await takeOutside($, scope, null)]).toEqual([[], []])
})
