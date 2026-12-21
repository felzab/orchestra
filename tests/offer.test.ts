import type { CommandRunInput, EngineInterface, On, SessionMeasureInput, UsageUnit } from 'claude-code'
import { type Engine, expect, test } from 'claude-code/testing'
import { keyOf } from '../mod/core/paths.ts'
import { isOffered, setOffered } from '../mod/events/offer.ts'
import { findHeldWork, makeScope } from '../mod/events/session.ts'
import { makeEngine } from './engine.ts'

/** Who provides a tool or an agent, in the form of checks/payloads/windows/tool.offer.list.mod-tool.json. */
const provider = { plugin: 'orchestra@inline', tier: 'user' } as const
const tool = { tool: 'mcp__orchestra__status', provider, for: 'list' } as const
const agent = { agent: 'orchestra:writer', description: 'Writes', source: 'plugin', provider }
const end = { reason: 'clear', sessionId: 's1', resume: { id: 's1' } } as const

const typed = (page: string): CommandRunInput => ({
  command: `orchestra:${page}`,
  args: '',
  origin: { kind: 'composer' },
  presentation: { isFullscreen: false, columns: 80 },
})

/** Answers as Claude Code does beneath the mod. */
function answerBeneath(on: On): void {
  on('tool.offer', () => ({ isOffered: true }))
  on('agent.offer', () => ({ isOffered: true }))
  on('command.run', () => ({ text: 'the page' }))
  on('prompt.submit', (_$, e) => ({ text: e.text }))
  on('turn.start', (_$, e) => ({ turnId: e.turnId }))
  on('session.measure', (_$, e) => ({ changed: e.changed }))
  on('session.end', (_$, e) => ({ sessionId: e.sessionId }))
}

const offers = async ($: Engine) => [(await $.tool.offer(tool)).isOffered, (await $.agent.offer(agent)).isOffered]

test('a page under way and the end of a conversation each reach the next request', async ($, on) => {
  answerBeneath(on)
  const askedAgain: string[] = []
  on('ui.invalidate', (_$, e) => {
    askedAgain.push(e.event)
    return { value: undefined }
  })
  // Without `breakPromptCache` a changed answer waits for a new conversation.
  expect(await $.tool.offer(tool)).toEqual({ isOffered: false, breakPromptCache: true })
  await $.command.run(typed('start'))
  expect(askedAgain).toEqual(['tool.offer'])
  expect(await $.tool.offer(tool)).toEqual({ isOffered: true, breakPromptCache: true })
  await $.session.end(end)
  expect(askedAgain).toEqual(['tool.offer', 'tool.offer'])
})

test('each page for a model brings the tools and the agents, until the conversation ends', async ($, on) => {
  answerBeneath(on)
  for (const page of ['start', 'setup', 'away', 'issue']) {
    expect(await offers($)).toEqual([false, false])
    expect((await $.command.run(typed(page))).text).toBe('the page')
    await $.turn.start({ text: '', turnId: 't2' })
    expect(await offers($)).toEqual([true, true])
    await $.session.end(end)
    expect(await offers($)).toEqual([false, false])
  }
})

test("an agent of orchestra's is offered its tools after a clear too, and another agent and the chat are not", async ($, on) => {
  answerBeneath(on)
  await $.command.run(typed('start'))
  await $.session.end(end)
  const asked = { tool: 'mcp__orchestra__report', provider, for: 'call', agentId: 'a1' } as const
  const isOfferedTo = async (subagentType: string) => (await $.tool.offer({ ...asked, subagentType })).isOffered
  expect(await isOfferedTo('orchestra:runner')).toBe(true)
  expect(await isOfferedTo('general-purpose')).toBe(false)
  expect((await $.tool.offer(tool)).isOffered).toBe(false)
})

// A folder with a work of this conversation's, and what a start of the mod finds there

const me = 'this-conversation'
const data = '/home/ada/.local/share/orchestra'
const since = '2026-01-02T03:04:05+00:00'

async function folderOf(conversation: string, sessionEnd: string | null) {
  const session = {
    number: 1,
    name: 'shop-1',
    branch: null,
    base: null,
    conversations: [{ id: conversation, title: null, since }],
    start: since,
    end: sessionEnd,
    way: 'full',
    wayReason: null,
    changedLinesAtOpen: null,
  }
  const work = {
    format: 1,
    name: 'shop',
    kind: 'build',
    workspace: '/shop',
    remote: null,
    capabilities: { git: null, remote: null, publish: null, browser: null, gh: null },
    pluginVersion: '1.0.0',
    createdAt: since,
    confirmed: since,
    sentOn: null,
    end: null,
    sessions: [session],
  }
  const engine = makeEngine({
    conversation: me,
    env: { HOME: '/home/ada' },
    files: {
      '/shop/a.txt': '',
      [`${data}/held/${await keyOf('/shop')}.json`]: JSON.stringify({ conversation, title: null, work: 'shop' }),
      [`${data}/shop/work.json`]: JSON.stringify(work),
    },
  })
  const process = { run: () => Promise.reject(new Error('$.process.run(git) failed to start: ENOENT')) }
  return { ...engine, $: { ...engine.$, process } as unknown as EngineInterface }
}

const start = async ($: EngineInterface): Promise<void> => {
  await findHeldWork($, await makeScope($, { signal: new AbortController().signal, budget: { remainingMs: 40_000 } }))
}

test('a conversation that a new process takes up is offered the tools where its session has no end', async () => {
  const live = await folderOf(me, null)
  await start(live.$)
  expect(await isOffered(live.$)).toBe(true)
  const ended = await folderOf(me, since)
  await start(ended.$)
  expect(await isOffered(ended.$)).toBe(false)
})

test('a chat that typed setup and holds no session keeps the tools when the mod is loaded again', async () => {
  for (const { $ } of [await folderOf('another', null), await folderOf(me, since)]) {
    await setOffered($, true)
    await start($)
    expect(await isOffered($)).toBe(true)
  }
})

// A plain chat

/** Stands in for the computer, whose disk and programs answer nothing, and lists each call of them. */
function listCalls(on: On): string[] {
  on('session.info', () => ({ value: { transcriptPath: '', platform: 'linux' } }))
  on('session.root', () => ({ value: '/shop' }))
  on('session.id', () => ({ value: me }))
  on('env.get', (_$, e) => ({ value: e.name === 'HOME' ? '/home/ada' : undefined }))
  const asked: string[] = []
  const deny = (call: string) => () => {
    asked.push(call)
    return { deny: 'it is only listed' }
  }
  on('fs.exists', deny('fs.exists'))
  on('fs.read', deny('fs.read'))
  on('fs.stat', deny('fs.stat'))
  on('fs.list', deny('fs.list'))
  on('fs.write', deny('fs.write'))
  on('fs.rename', deny('fs.rename'))
  on('fs.remove', deny('fs.remove'))
  on('process.run', deny('process.run'))
  return asked
}

/** checks/payloads/windows/session.measure.with-rate-limits.json */
const measured = (changed: UsageUnit[]): SessionMeasureInput => ({
  context: { tokens: 35465, window: 1_000_000, percent: 4 },
  rateLimits: [{ kind: 'seven_day', percentUsed: 50, resetsAt: '2030-01-01T00:00:00.000Z' }],
  cost: { usd: 0.007249300000000001 },
  changed,
})

test('a plain chat is offered nothing, and its events ask the disk and other programs nothing', async ($, on) => {
  answerBeneath(on)
  // What the look at its start leaves behind where it holds no work.
  on('state.get', { key: 'heldWork' }, () => ({ value: { value: null, version: 1 } }))
  const asked = listCalls(on)
  const state: string[] = []
  on('state.get', (_$, e, next) => {
    state.push(e.key)
    return next(e)
  })
  on('state.set', (_$, e, next) => {
    state.push(e.key)
    return next(e)
  })
  expect(await offers($)).toEqual([false, false])
  await $.prompt.submit({ text: 'hello', wait: false, origin: { kind: 'composer' } })
  await $.turn.start({ text: 'hello', turnId: 't1' })
  state.length = 0
  for (let turn = 1; turn <= 2; turn += 1) await $.session.measure(measured(['context', 'rateLimits', 'cost']))
  // Whether the tools are offered is all that tells it from a conversation orchestra works in.
  expect(state).toEqual(['offered', 'offered'])
  await $.session.end(end)
  expect(asked).toEqual([])
})

test('a measurement in which no window moved asks nothing either, where the tools are offered', async ($, on) => {
  answerBeneath(on)
  const asked = listCalls(on)
  await $.command.run(typed('away'))
  await $.session.measure(measured(['context', 'cost']))
  expect(asked).toEqual([])
  await $.session.measure(measured(['context', 'rateLimits', 'cost']))
  expect(asked).not.toEqual([])
})

test('the start of a plain chat writes nothing, also in a folder where another conversation works', async () => {
  const { $, files, steps } = await folderOf('another', null)
  const before = [...files]
  await start($)
  expect(steps).toEqual([])
  expect([...files]).toEqual(before)
  expect(await isOffered($)).toBe(false)
})
