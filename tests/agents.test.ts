import type { AgentInfo, AgentStatus, EngineInterface } from 'claude-code'
import { expect, test } from 'claude-code/testing'
import type { Helper } from '../mod/core/records.ts'
import { nextCheckName, runs } from '../mod/io/agents.ts'
import { data, makeCaller, me, recorded, worked } from './caller.ts'
import { makeEngine } from './engine.ts'

test('a name that another work of the same conversation gave is given to nobody else', async () => {
  const { files = {} } = worked(me, { conversations: [{ id: me, title: null, since: recorded.createdAt }] })
  const beside = (name: string, conversation: string, ...orders: readonly string[]) => {
    const text = (files[`${data}/shop/work.json`] ?? '').replaceAll('"shop"', `"${name}"`).replaceAll(me, conversation)
    return { [`${data}/${name}/work.json`]: text, ...Object.fromEntries(orders.map((order) => [`${data}/${name}/briefs/${order}`, ''])) }
  }
  const { $ } = makeCaller({ files: { ...files, ...beside('cart', me, 'CHECK.md', 'CHECK-2.md', 'CHECK-4.md.tmp-0123abcd'), ...beside('tax', 'other', 'CHECK-4.md') } })
  expect(await nextCheckName($, `${data}/shop`, [])).toBe('CHECK-3')
  expect(await nextCheckName($, `${data}/shop`, ['CHECK-3'])).toBe('CHECK-4')
})

// Whether an agent runs

function record(state: Helper['state'], agentId: string | null = 'a1'): Helper {
  return { name: 'CHECK-2', session: 'shop-2', state, report: null, agentId }
}

function listing(status: AgentStatus, id = 'a1'): AgentInfo {
  return { id, name: 'CHECK-2', description: 'CHECK-2', type: 'general-purpose', status } as AgentInfo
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
