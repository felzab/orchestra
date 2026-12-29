import type { CommandRunInput, On, SessionMeasureInput, UsageUnit } from 'claude-code'
import { type Engine, expect, test } from 'claude-code/testing'
import { isOffered, setOffered } from '../mod/io/offered.ts'
import { lookUpWork } from '../mod/events/session.ts'
import { makeCaller, me, run, started, worked } from './caller.ts'
import { loadLimit, standIn } from './engine.ts'

/** Who provides a tool or an agent, as recorded with Claude Code 2.1.352. */
const provider = { plugin: 'orchestra@inline', tier: 'user' } as const
const tool = { tool: 'mcp__orchestra__status', provider, for: 'list' } as const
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
  on('command.run', () => ({ text: 'the page' }))
  on('prompt.submit', (_$, e) => ({ text: e.text }))
  on('classic.UserPromptSubmit', () => ({}))
  on('turn.start', (_$, e) => ({ turnId: e.turnId }))
  on('session.measure', (_$, e) => ({ changed: e.changed }))
  on('session.end', (_$, e) => ({ sessionId: e.sessionId }))
}

const offers = async ($: Engine) => (await $.tool.offer(tool)).isOffered

test('a page under way and the end of a conversation each reach the next request', { timeoutMs: loadLimit }, async ($, on) => {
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

test('each page for a model brings the tools to the conversation and to no agent, until the conversation ends', { timeoutMs: loadLimit }, async ($, on) => {
  answerBeneath(on)
  for (const page of ['start', 'setup', 'issue']) {
    expect(await offers($)).toBe(false)
    expect((await $.command.run(typed(page))).text).toBe('the page')
    await $.turn.start({ text: '', turnId: 't2' })
    expect(await offers($)).toBe(true)
    for (const subagentType of ['general-purpose', 'Explore']) {
      expect((await $.tool.offer({ ...tool, agentId: 'a1', subagentType })).isOffered).toBe(false)
    }
    await $.session.end(end)
    expect(await offers($)).toBe(false)
  }
})

test('a chat that typed setup beside the work of another keeps the tools when the mod is loaded again', async () => {
  const transcriptPath = '/home/ada/transcript.jsonl'
  const { $: made, files } = makeCaller(worked('another'))
  files.set(transcriptPath, '{}')
  const $ = standIn(made, { session: { info: () => Promise.resolve({ transcriptPath, platform: 'linux' }) } })
  await setOffered($, true)
  await lookUpWork($, run)
  expect(await isOffered($)).toBe(true)
})

// A plain chat

/** Stands in for the computer, whose disk and programs answer nothing, and lists each call of them. */
function listCalls(on: On): string[] {
  on('session.info', () => ({ value: { transcriptPath: '/home/ada/new.jsonl', platform: 'linux' } }))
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
  on('tool.register', (_$, e) => ({ value: { tool: e.name } }))
  on('session.start', () => ({ cwd: '/shop' }))
  return asked
}

/** A measure of the session, as recorded with Claude Code 2.1.352. */
const measured = (changed: UsageUnit[]): SessionMeasureInput => ({
  context: { tokens: 35465, window: 1_000_000, percent: 4 },
  rateLimits: [{ kind: 'seven_day', percentUsed: 50, resetsAt: '2030-01-01T00:00:00.000Z' }],
  cost: { usd: 0.007249300000000001 },
  changed,
})

test('a plain chat is offered nothing, and its events ask the disk and other programs nothing', { timeoutMs: loadLimit }, async ($, on) => {
  answerBeneath(on)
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
  await $.session.start(started)
  // Whether it is a new one.
  expect(asked.splice(0)).toEqual(['fs.exists'])
  expect(await offers($)).toBe(false)
  await $.prompt.submit({ text: 'hello', wait: false, origin: { kind: 'composer' } })
  await $.classic.UserPromptSubmit({ prompt: 'hello', session_title: 'mine' })
  await $.turn.start({ text: 'hello', turnId: 't1' })
  state.length = 0
  for (let turn = 1; turn <= 2; turn += 1) await $.session.measure(measured(['context', 'rateLimits', 'cost']))
  // Whether the tools are offered is all that tells it from a conversation orchestra works in.
  expect(state).toEqual(['offered', 'offered'])
  await $.session.end(end)
  expect(asked).toEqual([])
})

test('a measurement in which no window moved asks nothing either, where the tools are offered', { timeoutMs: loadLimit }, async ($, on) => {
  answerBeneath(on)
  const asked = listCalls(on)
  await $.command.run(typed('issue'))
  await $.session.measure(measured(['context', 'cost']))
  expect(asked).toEqual([])
  await $.session.measure(measured(['context', 'rateLimits', 'cost']))
  expect(asked).not.toEqual([])
})
