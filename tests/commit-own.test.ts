// A commit of the person's own files.
import { expect, test } from 'claude-code/testing'
import { makeScope } from '../mod/events/session.ts'
import { commitOwn, keptOut } from '../mod/io/commit-own.ts'
import { notYetTexts } from '../mod/text/not-yet.ts'
import { makeCaller, me, run, worked } from './caller.ts'

test('nothing is committed yet, and the answer says so', async () => {
  const { $ } = makeCaller(worked(me))
  const scope = await makeScope($, run)
  expect(await keptOut($, scope)).toEqual({ denied: [], secret: [] })
  expect(await commitOwn($, scope, 'The folder as it was')).toEqual({ kind: 'failed', text: notYetTexts.step })
})
