// What `open` does to a record that stands, by which the check knows what it has to look at.
import { expect, test } from 'claude-code/testing'
import type { Check, Work } from '../mod/core/work.ts'
import { open, type OpenInput } from '../mod/ops/open.ts'
import { inProject, makeCaller, me, workRecord } from './caller.ts'
import { now } from './engine.ts'

const later = new Date(now + 3_600_000).toISOString()
const look = { askedAt: later, commit: 'c2', answeredAt: later, status: 'completed' } as const
const looked: readonly Check[] = [{ agentId: 'a1', errand: 'all', inPlaceOf: null, looks: [look] }]

/** What the record holds after `open` was called so, two hours after the work began, and the commit the folder stands on. */
async function reopen(work: Partial<Work>, input: Omit<OpenInput, 'work'> = {}) {
  const { $, made, record } = inProject(makeCaller({ now: now + 7_200_000, work: { from: 'c1', ...work } }))
  const { isDone } = await open($, { work: 'shop', ...input })
  const { wishAt, from, level, conversations, endedAt } = record()
  return { isDone, isMoved: wishAt !== workRecord().wishAt, from, level, conversations, endedAt, head: made.commitOf('main') }
}

test('a wish on the way moves the wish, and the state before stays until somebody has looked at all of it', async () => {
  expect(await reopen({}, { wish: true })).toMatchObject({ isMoved: true, from: 'c1', level: 'simple' })
  expect(await reopen({ checks: looked }, { wish: true })).toMatchObject({ isMoved: true, from: 'c2' })
  const harm = looked.map((check) => ({ ...check, errand: 'harm' as const }))
  expect(await reopen({ checks: harm }, { wish: true })).toMatchObject({ from: 'c1' })
})

test('a wish lowers the level of nothing that nobody has looked at', async () => {
  expect((await reopen({ level: 'thorough' }, { wish: true })).level).toBe('thorough')
  expect((await reopen({}, { wish: true, unchecked: true })).level).toBe('simple')
  expect((await reopen({ checks: looked }, { wish: true, unchecked: true })).level).toBe('unchecked')
  expect((await reopen({}, { wish: true, way: 'thorough' })).level).toBe('thorough')
})

test('going on after a break changes no more than whose work it is', async () => {
  const gone = await reopen({ conversations: [me, 'another'], level: 'thorough' })
  expect(gone).toMatchObject({ isDone: true, isMoved: false, from: 'c1', level: 'thorough', conversations: ['another', me] })
})

test('a wish or a stage after the end begins at the commit that stands then, at its own level', async () => {
  const again = await reopen({ endedAt: later, level: 'thorough', checks: looked })
  expect(again).toMatchObject({ isMoved: true, from: again.head, level: 'simple', endedAt: null })
})
