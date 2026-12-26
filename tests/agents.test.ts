import type { AgentInfo, AgentStatus, EngineInterface } from 'claude-code'
import { expect, test } from 'claude-code/testing'
import type { Helper } from '../mod/core/records.ts'
import { nextName, runs } from '../mod/io/agents.ts'
import { data, makeCaller, me, recorded, worked } from './caller.ts'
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
    const { $ } = makeEngine({ files: briefs(...files), env: { HOME: '/home/ada' } })
    expect(await nextName($, folder, item, job)).toEqual({ kind: 'name', name })
  }
})

test('a name that another work of the same conversation gave is given to nobody else', async () => {
  const { files = {} } = worked(me, { conversations: [{ id: me, title: null, since: recorded.createdAt }] })
  const beside = (name: string, conversation: string, ...orders: readonly string[]) => {
    const text = (files[`${data}/shop/work.json`] ?? '').replaceAll('"shop"', `"${name}"`).replaceAll(me, conversation)
    return { [`${data}/${name}/work.json`]: text, ...Object.fromEntries(orders.map((order) => [`${data}/${name}/briefs/${order}`, ''])) }
  }
  const { $ } = makeCaller({ files: { ...files, ...beside('cart', me, 'S1-BUILD.md', 'S1-BUILD-2.md'), ...beside('tax', 'other', 'S1-BUILD-7.md') } })
  expect(await nextName($, `${data}/shop`, 'S1', 'build')).toEqual({ kind: 'name', name: 'S1-BUILD-3' })
  expect(await nextName($, `${data}/shop`, 'S1', 'fix')).toEqual({ kind: 'name', name: 'S1-FIX' })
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

const engineWith = (...list: AgentInfo[]): EngineInterface =>
  ({ ...makeEngine().$, agent: { list: () => Promise.resolve(list) } }) as unknown as EngineInterface

test('an agent runs where the list names its id as at work, whatever its record reads and whoever bears its name', async () => {
  for (const status of ['pending', 'running', 'waiting'] as const) {
    const $ = engineWith(listing('completed', 'a2'), listing(status))
    expect([status, await runs($, record('reported'))]).toEqual([status, true])
  }
  for (const status of ['idle', 'completed', 'failed', 'killed'] as const) {
    const $ = engineWith(listing('running', 'a2'), listing(status))
    expect([status, await runs($, record('running'))]).toEqual([status, false])
    // An agent without an id has not started, whoever bears its name.
    expect(await runs($, record('dispatched', null))).toBe(false)
  }
  // As an agent of an earlier process, whose record still reads running.
  expect(await runs(engineWith(listing('running', 'a2')), record('running'))).toBe(false)
})
