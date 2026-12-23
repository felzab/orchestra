// What the view of a session about to begin says of the requirements that have to hold before it.
import { expect, test } from 'claude-code/testing'
import type { Plan, PlannedSession } from '../mod/core/records.ts'
import { makeScope } from '../mod/events/session.ts'
import { needParts } from '../mod/ops/start-needs.ts'
import { callOf, data, makeCaller, recorded, run, worked } from './caller.ts'

test('a requirement that has to hold first is named with its state, and as a failed check unless it is proven', async () => {
  const need = (id: string) => ({ text: `${id} holds.`, requirement: id })
  const next: PlannedSession = {
    ...{ number: 2, name: 'shop-2', state: 'planned', specification: null },
    preconditions: [need('REQ-1'), need('REQ-2'), need('REQ-9'), { text: 'The tests pass.', command: ['pnpm', 'test'] }],
  }
  const words = { statement: 'It adds up.', source: 'sentence 1', proof: 'A test' }
  const evidence = [{ at: recorded.createdAt, kind: 'test', what: 'pnpm test', result: '0', commit: null, landing: null }] as const
  const plan: Plan = {
    format: 1,
    sessions: [next],
    requirements: [
      { id: 'REQ-1', ...words, evidence },
      { id: 'REQ-2', ...words, dropped: { ruling: 1 } },
    ],
  }
  const engine = makeCaller({ files: { ...worked('other').files, [`${data}/shop/plan.json`]: JSON.stringify(plan) } })
  const linesAt = async (end: string | null, goesOn = true): Promise<readonly string[]> => {
    const work = { ...recorded, sessions: recorded.sessions.map((session) => ({ ...session, end })) }
    const state = { work, lastLine: null, next, helpers: [], unreadable: [] }
    const view = { states: [state], ended: [], goesOn, isUntyped: false, byHand: null, unreadable: [] }
    const parts = needParts(engine.$, view)
    const scope = { ...(await makeScope(engine.$, run)), ...callOf('begin', 'coordinator') }
    return (await Promise.all(parts.map((part) => part.lines({ ...scope, isTyped: false, notes: [] })))).flat()
  }
  expect((await linesAt(recorded.createdAt)).slice(1)).toEqual([
    '- REQ-1: shown to hold (REQ-1 holds.)',
    '- REQ-2: given up on your word, so this check failed (REQ-2 holds.)',
    '- REQ-9: not in the plan, so this check failed (REQ-9 holds.)',
  ])
  engine.files.set(`${data}/shop/plan.json`, '{')
  expect((await linesAt(recorded.createdAt))[1]).toBe('- REQ-1: not known, since the plan cannot be read (REQ-1 holds.)')
  // The next session does not begin while one is open, and none of a work that only waits here.
  expect([await linesAt(null), await linesAt(recorded.createdAt, false)]).toEqual([[], []])
})
