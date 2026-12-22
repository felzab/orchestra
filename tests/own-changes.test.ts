// The person's uncommitted changes where a session begins or goes on.
import { expect, test } from 'claude-code/testing'
import { makeScope } from '../mod/events/session.ts'
import { settleChanges, unstageCarried } from '../mod/io/own-changes.ts'
import { makeCaller, me, run, worked } from './caller.ts'

test('nothing is committed or carried yet', async () => {
  const { $ } = makeCaller(worked(me))
  const scope = await makeScope($, run)
  for (const answer of ['commit', 'carry'] as const) {
    expect(await settleChanges($, scope, answer, 'main')).toEqual({ kind: 'goes', said: [], carried: [] })
  }
  expect(await unstageCarried($, scope)).toEqual({ kind: 'goes', said: [] })
})
