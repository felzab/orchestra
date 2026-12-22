// What an agent left uncommitted.
import { expect, test } from 'claude-code/testing'
import { makeScope } from '../mod/events/session.ts'
import { keepWork } from '../mod/io/keep-work.ts'
import { notYetTexts } from '../mod/text/not-yet.ts'
import { makeCaller, me, run, worked } from './caller.ts'

const agent = { name: 'S1-BUILD', session: 'shop-1', state: 'reported', report: null } as const

test('nothing is kept yet, and the answer says so', async () => {
  const { $ } = makeCaller(worked(me))
  expect(await keepWork($, await makeScope($, run), agent, 'Unfinished work of S1-BUILD')).toEqual({
    kind: 'stops',
    text: notYetTexts.step,
  })
})
