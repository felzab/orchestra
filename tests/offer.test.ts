// Who is offered orchestra's tools and its agent, and what a plain chat costs.
import type { CommandRunInput, On } from 'claude-code'
import { type Engine, expect, test } from 'claude-code/testing'
import { answerFrom, makeCaller, started } from './caller.ts'
import { loadLimit } from './engine.ts'

const provider = { plugin: 'orchestra@inline', tier: 'user' } as const
const tool = { tool: 'mcp__orchestra__begin', provider, for: 'list' } as const
const agent = { agent: 'orchestra:check', description: 'Checks a finished piece of work.', source: 'plugin', provider } as const
const end = { reason: 'clear', sessionId: 's1', resume: { id: 's1' } } as const

const typed = (page: string): CommandRunInput => ({
  command: `orchestra:${page}`,
  args: '',
  origin: { kind: 'composer' },
  presentation: { isFullscreen: false, columns: 80 },
})

function answerBeneath(on: On): void {
  on('agent.offer', () => ({ isOffered: true }))
  on('classic.UserPromptSubmit', () => ({}))
}

const offers = async ($: Engine) => [(await $.tool.offer(tool)).isOffered, (await $.agent.offer(agent)).isOffered]

test(
  'each page for a model brings the tools and the agent to the conversation, and no tool to an agent, until it ends',
  { timeoutMs: loadLimit },
  async ($, on) => {
    answerFrom(makeCaller(), on)
    answerBeneath(on)
    for (const page of ['start', 'setup', 'issue']) {
      // Without `breakPromptCache` a changed answer waits for a new conversation.
      expect(await $.tool.offer(tool)).toEqual({ isOffered: false, breakPromptCache: true })
      expect(await offers($)).toEqual([false, false])
      expect((await $.command.run(typed(page))).text).toBe('the page')
      expect(await offers($)).toEqual([true, true])
      expect((await $.tool.offer({ ...tool, agentId: 'a1', subagentType: 'Explore' })).isOffered).toBe(false)
      await $.session.end(end)
      expect(await offers($)).toEqual([false, false])
    }
  },
)

test('a change of the offer reaches the next request', { timeoutMs: loadLimit }, async ($, on) => {
  const engine = makeCaller()
  const askedAgain: string[] = []
  engine.$.ui.invalidate = (event) => void askedAgain.push(event)
  answerFrom(engine, on)
  answerBeneath(on)
  await $.command.run(typed('start'))
  await $.session.end(end)
  expect(askedAgain).toEqual(['tool.offer', 'tool.offer'])
})

test('a plain chat asks the disk and other programs nothing', { timeoutMs: loadLimit }, async ($, on) => {
  const engine = makeCaller()
  const asked: string[] = []
  const listed = (group: 'fs' | 'process') =>
    Object.fromEntries(
      Object.keys(engine.$[group]).map((name) => [name, () => (asked.push(name), Promise.reject(new Error('planted')))]),
    )
  Object.assign(engine.$.fs, listed('fs'))
  Object.assign(engine.$.process, listed('process'))
  answerFrom(engine, on)
  answerBeneath(on)
  on('tool.call', { tool: 'Bash' }, () => ({ result: 'done' }))
  on('tool.check', () => ({ decision: 'allow' as const }))
  on('turn.complete', (_$, e) => ({ text: e.answer }))
  await $.session.start(started)
  await $.prompt.submit({ text: 'hello', wait: false, origin: { kind: 'composer' } })
  await $.classic.UserPromptSubmit({ prompt: 'hello', session_title: 'mine' })
  await $.turn.start({ text: 'hello', turnId: 't1' })
  expect(await offers($)).toEqual([false, false])
  await $.tool.call({ tool: 'Bash', command: 'ls' })
  await $.session.measure({
    context: { tokens: 35465, window: 1_000_000, percent: 4 },
    rateLimits: [{ kind: 'seven_day', percentUsed: 50, resetsAt: '2030-01-01T00:00:00.000Z' }],
    cost: { usd: 0.0072 },
    changed: ['context', 'rateLimits', 'cost'],
  })
  await $.turn.complete({ answer: 'done', durationMs: 1, isAborted: false, turnId: 't1', reason: 'answer' })
  await $.session.end(end)
  expect(asked).toEqual([])
})
