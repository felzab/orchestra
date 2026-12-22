// The lines in the repository's info/exclude.
import { expect, test } from 'claude-code/testing'
import { makeScope } from '../mod/events/session.ts'
import { excludeLines } from '../mod/io/exclude-line.ts'
import { makeCaller, me, run, worked } from './caller.ts'

test('no line is written yet', async () => {
  const { $ } = makeCaller(worked(me))
  expect(await excludeLines($, await makeScope($, run), ['.claude/worktrees/'])).toEqual(null)
})
