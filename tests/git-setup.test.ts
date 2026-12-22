// The set-up of git in a folder that has none.
import { expect, test } from 'claude-code/testing'
import { makeScope } from '../mod/events/session.ts'
import { setUpGit } from '../mod/io/git-setup.ts'
import { notYetTexts } from '../mod/text/not-yet.ts'
import { makeCaller, me, run, worked } from './caller.ts'

test('git is set up nowhere yet, and the answer says so', async () => {
  const { $ } = makeCaller(worked(me))
  expect(await setUpGit($, await makeScope($, run))).toEqual({ kind: 'stops', text: notYetTexts.step })
})
