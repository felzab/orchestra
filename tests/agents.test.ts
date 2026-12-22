import type { AgentInfo, AgentStatus, EngineInterface } from 'claude-code'
import { expect, test } from 'claude-code/testing'
import type { Helper } from '../mod/core/records.ts'
import { nextName, noteStarted, runs } from '../mod/io/agents.ts'
import { makeEngine } from './engine.ts'

const folder = '/data/orchestra/shop'

function briefs(...names: string[]): Record<string, string> {
  return Object.fromEntries(names.map((name) => [`${folder}/briefs/${name}`, '# order']))
}

test("the next agent's name goes on from the orders of its own item and job, and is never one given before", async () => {
  const cases = [
    ['S7', 'review-code', [], 'S7-REVIEW-CODE'],
    ['S7', 'build', ['S7-BUILD.md'], 'S7-BUILD-2'],
    // The order between was taken away.
    ['S7', 'build', ['S7-BUILD.md', 'S7-BUILD-3.md'], 'S7-BUILD-4'],
    // The orders of other items and jobs, and what is no order.
    [
      'S1',
      'build',
      [
        'S1-BUILD.md',
        'S17-BUILD-5.md',
        'S1-BUILD-X.md',
        'S1-BUILD-2-3.md',
        'S1-FIX-4.md',
        'S1-BUILD-6.md.tmp-0123abcd',
        'S1-BUILD-7.txt',
      ],
      'S1-BUILD-2',
    ],
  ] as const
  for (const [item, job, files, name] of cases) {
    const { $ } = makeEngine({ files: briefs(...files) })
    expect(await nextName($, folder, item, job)).toEqual({ kind: 'name', name })
  }
})

test('a folder of orders that cannot be read gives no name', async () => {
  const engine = makeEngine({ files: briefs('S7-BUILD.md') })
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

function listing(status: AgentStatus, id = 'a1'): AgentInfo {
  return { id, name: 'S7-BUILD', description: 'S7-BUILD', type: 'orchestra:writer', status } as AgentInfo
}

/**
 * A `$` whose list of agents is the one given, and that started the agents of the ids given, all at once. Its state keeps
 * a value for each member of a family, by its `id`, as Claude Code does. Each call answers only after the calls already
 * made, so that two at once interleave.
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
  await Promise.all(started.map((agentId) => noteStarted($, agentId)))
  return $
}

test("where the list names an agent's id, its status there decides, whatever its record reads and whoever bears its name", async () => {
  for (const status of ['pending', 'running', 'waiting'] as const) {
    const $ = await engineWith([listing('completed', 'a2'), listing(status)])
    expect([status, await runs($, record('reported'))]).toEqual([status, true])
  }
  for (const status of ['idle', 'completed', 'failed', 'killed'] as const) {
    const $ = await engineWith([listing('running', 'a2'), listing(status)], ['a1'])
    expect([status, await runs($, record('running'))]).toEqual([status, false])
    // An agent without an id has not started, whoever bears its name.
    expect(await runs($, record('dispatched', null))).toBe(false)
  }
})

test('an agent the list does not name runs where this process started it and its record says it did not end', async () => {
  const $ = await engineWith([listing('running', 'a9')], ['a1', 'a2', 'a9'])
  for (const state of ['dispatched', 'running'] as const) {
    // Both of two agents started at once are noted.
    for (const id of ['a1', 'a2']) expect([state, id, await runs($, record(state, id))]).toEqual([state, id, true])
    expect([state, await runs($, record(state, 'a3'))]).toEqual([state, false])
  }
  for (const state of ['reported', 'ended', 'failed', 'stopped'] as const) {
    expect([state, await runs($, record(state))]).toEqual([state, false])
  }
})
