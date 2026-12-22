// Which service syncs a folder.
import { expect, test } from 'claude-code/testing'
import { syncedOf } from '../mod/io/synced.ts'
import { makeCaller, me, worked } from './caller.ts'

test('no service is known yet', async () => {
  const { $ } = makeCaller(worked(me))
  expect(await syncedOf($, '/shop')).toEqual(null)
})
