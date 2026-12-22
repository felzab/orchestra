// What is found in a project's folder before anything is made there.
import { expect, test } from 'claude-code/testing'
import { makeScope } from '../mod/events/session.ts'
import { lookAtFolder } from '../mod/io/folder-look.ts'
import { makeCaller, me, run, worked } from './caller.ts'

test('the look says whether the folder has git, and has no note yet', async () => {
  const { $ } = makeCaller(worked(me))
  expect(await lookAtFolder($, await makeScope($, run))).toEqual({ git: 'no', files: null, bytes: null, notes: [] })
})
