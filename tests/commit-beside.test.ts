// The person's own changes before a landing.
import { expect, test } from 'claude-code/testing'
import { makeScope } from '../mod/events/session.ts'
import { commitBeside } from '../mod/io/commit-beside.ts'
import { makeCaller, me, run, worked } from './caller.ts'

test('nothing is committed yet, and the landing goes on', async () => {
  const { $ } = makeCaller(worked(me))
  expect(await commitBeside($, await makeScope($, run))).toEqual({ kind: 'goes', said: [] })
})
