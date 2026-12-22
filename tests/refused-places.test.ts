// The folders in which git is never set up.
import { expect, test } from 'claude-code/testing'
import { refusedPlaceOf } from '../mod/io/refused-places.ts'
import { makeCaller, me, worked } from './caller.ts'

test('no folder is refused yet', async () => {
  const { $ } = makeCaller(worked(me))
  expect(await refusedPlaceOf($, '/home/ada')).toEqual(null)
})
