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

test('a conversation is offered the tools from the moment it is said until it is taken back', async () => {
  const { $ } = makeEngine()
  expect(await isOffered($)).toBe(false)
  await setOffered($, true)
  expect(await isOffered($)).toBe(true)
  await setOffered($, false)
  expect(await isOffered($)).toBe(false)
})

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

for (const page of ['start', 'setup', 'away', 'back', 'issue']) {
  test(`the page ${page} brings the tools and the agents, until the conversation ends`, async ($, on) => {
    answerBeneath(on)
    expect(await offers($)).toEqual([false, false])
    expect((await $.command.run(typed(page))).text).toBe('the page')
    await $.turn.start({ text: '', turnId: 't2' })
    expect(await offers($)).toEqual([true, true])
    await $.session.end(end)
    expect(await offers($)).toEqual([false, false])
  })
}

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
    account: null,
    way: 'full',
    wayReason: null,
    changedLinesAtOpen: null,
    unchecked: false,
  }
  const work = {
    format: 1,
    name: 'shop',
    kind: 'build',
    workspace: '/shop',
    remote: null,
    capabilities: { git: null, remote: null, publish: null, browser: null, gh: null, ci: null },
    pluginVersion: '1.0.0',
    createdAt: since,
    confirmed: since,
    copiedFrom: null,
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
  const kept: string[] = []
  on('state.set', (_$, e, next) => {
    kept.push(e.key)
    return next(e)
  })
  expect(await offers($)).toEqual([false, false])
  await $.prompt.submit({ text: 'hello', wait: false, origin: { kind: 'composer' } })
  await $.turn.start({ text: 'hello', turnId: 't1' })
  for (let turn = 1; turn <= 2; turn += 1) await $.session.measure(measured(['context', 'rateLimits', 'cost']))
  await $.session.end(end)
  expect(asked).toEqual([])
  // All that is kept of it stands in the conversation's own state, and is written there once.
  expect(kept.filter((key) => key !== 'offered')).toEqual(['weekSeen'])
})

for (const event of ['state.get', 'state.set'] as const) {
  test(`a plain chat hears nothing where its week cannot be kept, refused at ${event}`, async ($, on) => {
    answerBeneath(on)
    const asked = listCalls(on)
    const said: string[] = []
    on('ui.log', (_$, e) => {
      said.push(e.text)
      return { value: undefined }
    })
    let refusals = 0
    on(event, { key: 'weekSeen' }, () => {
      refusals += 1
      return { deny: 'refused' }
    })
    const changed: UsageUnit[] = ['rateLimits']
    expect(await $.session.measure(measured(changed))).toEqual({ changed })
    expect(refusals).toBe(1)
    expect([asked, said]).toEqual([[], []])
  })
}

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
