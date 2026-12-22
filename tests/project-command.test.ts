// The commands of the project's own file.
import { expect, test } from 'claude-code/testing'
import { makeScope } from '../mod/events/session.ts'
import { runProject } from '../mod/io/project-command.ts'
import { makeCaller, me, run, worked } from './caller.ts'

test('no command of the project runs yet', async () => {
  const { $ } = makeCaller(worked(me))
  expect(await runProject($, await makeScope($, run), 'pnpm test', { folder: '/shop', timeoutMs: null })).toEqual({
    kind: 'notRun',
    why: 'unasked',
  })
})
