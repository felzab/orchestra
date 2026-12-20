import type { AgentInfo, AgentStatus, EngineInterface } from 'claude-code'
import { expect, test } from 'claude-code/testing'
import type { Helper } from '../mod/core/records.ts'
import { nextName, noteStarted, runs } from '../mod/io/agents.ts'
import { makeEngine } from './engine.ts'

const folder = '/data/orchestra/shop'

function briefs(...names: string[]): Record<string, string> {
  return Object.fromEntries(names.map((name) => [`${folder}/briefs/${name}.md`, '# order']))
}

test('the first agent of an item and a job bears their names, the job in capitals', async () => {
  const { $ } = makeEngine({ files: briefs('S7-BUILD', 'S6-REVIEW-CODE-2') })
  expect(await nextName($, folder, 'S7', 'review-code')).toEqual({ kind: 'name', name: 'S7-REVIEW-CODE' })
  expect(await nextName($, folder, 'S6', 'build')).toEqual({ kind: 'name', name: 'S6-BUILD' })
})

test('without a folder of orders the first name is given', async () => {
  const { $ } = makeEngine()
  expect(await nextName($, folder, 'S1', 'read-plan')).toEqual({ kind: 'name', name: 'S1-READ-PLAN' })
})

test('the second agent is -2, and the third -3 also where the second was briefed and never dispatched', async () => {
  // An order never dispatched has no record in agents/, and still holds its name.
  const second = makeEngine({ files: briefs('S7-BUILD') })
  expect(await nextName(second.$, folder, 'S7', 'build')).toEqual({ kind: 'name', name: 'S7-BUILD-2' })
  const third = makeEngine({ files: { ...briefs('S7-BUILD', 'S7-BUILD-2'), [`${folder}/agents/S7-BUILD.json`]: '{}' } })
  expect(await nextName(third.$, folder, 'S7', 'build')).toEqual({ kind: 'name', name: 'S7-BUILD-3' })
})

test('a name is never given again, also where an order between was taken away', async () => {
  const { $ } = makeEngine({ files: briefs('S7-BUILD', 'S7-BUILD-3') })
  expect(await nextName($, folder, 'S7', 'build')).toEqual({ kind: 'name', name: 'S7-BUILD-4' })
})

test("the orders of other items and jobs, and what is no order, take no number of this one's", async () => {
  const files = {
    ...briefs('S1-BUILD', 'S17-BUILD-5', 'S1-BUILD-X', 'S1-BUILD-2-3', 'S1-FIX-4'),
    [`${folder}/briefs/S1-BUILD-6.md.tmp-0123abcd`]: '',
    [`${folder}/briefs/S1-BUILD-7.txt`]: '',
  }
  const { $ } = makeEngine({ files })
  expect(await nextName($, folder, 'S1', 'build')).toEqual({ kind: 'name', name: 'S1-BUILD-2' })
})

test('a folder of orders that cannot be read gives no name', async () => {
  const engine = makeEngine({ files: briefs('S7-BUILD') })
  const $ = {
    ...engine.$,
    fs: { ...engine.$.fs, list: () => Promise.reject(new Error('EACCES: permission denied, scandir failed: EACCES')) },
  } as unknown as EngineInterface
  const found = await nextName($, folder, 'S7', 'build')
  expect(found).toMatchObject({ kind: 'unreadable', file: { path: `${folder}/briefs`, cause: 'held' } })
})

// Whether an agent runs

function record(state: Helper['state'], agentId: string | null = 'a1'): Helper {
  return { name: 'S7-BUILD', session: 'shop-2', state, report: null, agentId }
}

function listing(status: AgentStatus, fields: Partial<AgentInfo> = {}): AgentInfo {
  return {
    id: 'a1',
    name: 'S7-BUILD',
    description: 'S7-BUILD',
    type: 'orchestra:writer',
    status,
    kind: 'local_agent',
    ...fields,
  } as AgentInfo
}

/**
 * A `$` whose list of agents is the one given, and that started the agents named. Its state keeps a value for each member
 * of a family, by its `id`, as Claude Code does. Each call answers only after the calls already made, so that two at
 * once interleave.
 */
async function engineWith(list: readonly AgentInfo[], started: readonly string[] = []): Promise<EngineInterface> {
  const values = new Map<string, unknown>()
  const place = ({ key, id }: { key: string; id?: string }): string => `${key}#${id ?? ''}`
  const later = <T>(work: () => T): Promise<T> => Promise.resolve().then(work)
  const state = {
    get: (ref: { key: string; id?: string }) => later(() => ({ value: values.get(place(ref)), version: 0 })),
    set: (ref: { key: string; id?: string }, value: unknown) =>
      later(() => {
        values.set(place(ref), value)
        return { isSet: true, version: 1 }
      }),
  }
  const agent = { list: () => Promise.resolve([...list]) }
  const $ = { ...makeEngine().$, agent, state } as unknown as EngineInterface
  for (const name of started) await noteStarted($, 'shop', name)
  return $
}

for (const status of ['pending', 'running', 'waiting', 'idle'] as const) {
  test(`an agent the list gives as ${status} runs, whatever its record reads`, async () => {
    const $ = await engineWith([listing(status)])
    expect(await runs($, 'shop', record('reported'))).toBe(true)
  })
}

for (const status of ['completed', 'failed', 'killed'] as const) {
  test(`an agent the list gives as ${status} does not run, also where its record reads running`, async () => {
    const $ = await engineWith([listing(status)], ['S7-BUILD'])
    expect(await runs($, 'shop', record('running'))).toBe(false)
  })
}

test('the list names an agent by its id once the record holds one, and by its name before', async () => {
  const $ = await engineWith([listing('completed'), listing('running', { id: 'a2', name: 'S7-BUILD' })])
  expect(await runs($, 'shop', record('running', 'a1'))).toBe(false)
  expect(await runs($, 'shop', record('running', 'a2'))).toBe(true)
  const before = await engineWith([listing('waiting', { id: 'a3' })])
  expect(await runs(before, 'shop', record('dispatched', null))).toBe(true)
})

for (const state of ['dispatched', 'running'] as const) {
  test(`an agent the list does not name runs where this process started it and its record reads ${state}`, async () => {
    expect(await runs(await engineWith([], ['S7-BUILD']), 'shop', record(state))).toBe(true)
    expect(await runs(await engineWith([]), 'shop', record(state))).toBe(false)
    expect(
      await runs(await engineWith([listing('running', { id: 'a9', name: 'S8-FIX' })]), 'shop', record(state)),
    ).toBe(false)
  })
}

for (const state of ['reported', 'ended', 'failed', 'stopped'] as const) {
  test(`an agent the list does not name does not run where its record reads ${state}`, async () => {
    expect(await runs(await engineWith([], ['S7-BUILD']), 'shop', record(state))).toBe(false)
  })
}

test("an agent of the same name that this process started in another work is not this one's", async () => {
  const $ = await engineWith([], ['S7-BUILD'])
  expect(await runs($, 'till', record('running'))).toBe(false)
})

test('two agents started at once are both noted', async () => {
  const $ = await engineWith([])
  await Promise.all([noteStarted($, 'shop', 'S7-BUILD'), noteStarted($, 'shop', 'S8-FIX')])
  expect(await runs($, 'shop', record('running'))).toBe(true)
  expect(await runs($, 'shop', { ...record('running'), name: 'S8-FIX' })).toBe(true)
})
