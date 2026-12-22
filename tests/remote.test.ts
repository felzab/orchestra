// The project's remote.
import { expect, test } from 'claude-code/testing'
import { remoteOf } from '../mod/io/remote.ts'
import { makeCaller, me, worked } from './caller.ts'

test('no remote is found yet', async () => {
  const { $ } = makeCaller(worked(me))
  expect(await remoteOf($, '/shop')).toBeNull()
})
