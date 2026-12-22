// Claude Code's sandbox.
import { expect, test } from 'claude-code/testing'
import { isSandboxed } from '../mod/io/sandbox.ts'
import { makeCaller, me, worked } from './caller.ts'

test('the sandbox counts as off yet', async () => {
  const { $ } = makeCaller(worked(me))
  expect(await isSandboxed($)).toEqual(false)
})
