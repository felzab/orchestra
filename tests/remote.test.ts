// The project's remote, and what the work's record says of it.
import { expect, test } from 'claude-code/testing'
import { makeScope } from '../mod/events/session.ts'
import { noteCapabilities, remoteOf } from '../mod/io/remote.ts'
import { makeCaller, me, run, worked } from './caller.ts'

test('no remote is found yet, and nothing is written of one', async () => {
  const engine = makeCaller(worked(me))
  const before = [...engine.files]
  expect(await remoteOf(engine.$, '/shop')).toBeNull()
  expect(await noteCapabilities(engine.$, await makeScope(engine.$, run), 'shop')).toBeNull()
  expect([...engine.files]).toEqual(before)
})
