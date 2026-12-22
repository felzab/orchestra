// A commit of the person's own files.
import { expect, test } from 'claude-code/testing'
import { makeScope } from '../mod/events/session.ts'
import { commitOwn } from '../mod/io/commit-own.ts'
import { notYetTexts } from '../mod/text/not-yet.ts'
import { makeCaller, me, run, worked } from './caller.ts'

test('nothing is committed yet, and the answer says so', async () => {
  const { $ } = makeCaller(worked(me))
  expect(await commitOwn($, await makeScope($, run), 'The folder as it was', {})).toEqual({
    kind: 'failed',
    text: notYetTexts.step,
  })
})
