// The operation `land`.
import { expect, test } from 'claude-code/testing'
import { answerCall } from '../mod/ops/do.ts'
import { makeRegistry } from '../mod/ops/registry.ts'
import { callOf, makeCaller, me, recorded, run, worked } from './caller.ts'

test('land says that this version does not do it yet, ends with 1 and changes nothing', async () => {
  const engine = makeCaller(worked(me, { conversations: [{ id: me, title: null, since: recorded.createdAt }] }))
  const before = [...engine.files]
  const { text, exitCode } = await answerCall(
    engine.$,
    makeRegistry(engine.$),
    callOf('land', 'coordinator', { agent: 'S1-BUILD' }),
    run,
  )
  expect(text).toBe('This version of orchestra cannot do "land" yet.')
  expect(exitCode).toBe(1)
  expect([...engine.files]).toEqual(before)
})
