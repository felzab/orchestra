// What becomes of a refusal of one of Claude Code's own tools: refused with orchestra's words, or passed once.
import { expect, test } from 'claude-code/testing'
import { makeScope } from '../mod/events/session.ts'
import { settleRefusal, withContext } from '../mod/ops/do.ts'
import { logged, makeCaller, me, run, worked } from './caller.ts'

const refusal = { reason: 'S2-BUILD holds this file', instead: null, isPassable: true }

test('without a refusal the call goes on and nothing is logged', async () => {
  const engine = makeCaller(worked(me))
  const settled = await settleRefusal(engine.$, await makeScope(engine.$, run), 'Edit', 'a1', null)
  expect([settled, logged(engine)]).toEqual([{ deny: null, unsaved: [] }, []])
})

test("an override passes the coordinator's refusal once, and an agent's never", async () => {
  const engine = makeCaller(worked(me))
  const scope = await makeScope(engine.$, run)
  const settle = (agentId: string | null, isPassable = true) =>
    settleRefusal(engine.$, scope, 'Edit', agentId, { ...refusal, isPassable })
  engine.state.set('passOnce', 'the person agreed')
  const agents = await settle('a1')
  expect(agents.deny).toBe(
    'Orchestra refused "Edit". S2-BUILD holds this file. Do not try it another way: message the coordinator.',
  )
  expect((await settle(null)).deny).toBeNull()
  expect((await settle(null)).deny).toContain('S2-BUILD holds this file.')
  expect(logged(engine)).toEqual(['refused', 'overridden', 'refused'])
  // One that nothing passes stands under an override too.
  engine.state.set('passOnce', 'the person agreed')
  expect((await settle(null, false)).deny).toContain('S2-BUILD holds this file.')
})

test("a sentence stands beside the call's result once, and beside a refusal none does", () => {
  expect(withContext({ result: 'done' }, [])).toEqual({ result: 'done' })
  expect(withContext({ result: 'done', context: ['old'] }, ['new', 'new'])).toEqual({
    result: 'done',
    context: ['old', 'new'],
  })
  expect(withContext({ deny: 'no' }, ['new'])).toEqual({ deny: 'no' })
})
