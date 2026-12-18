// What the registered mod does where nothing breaks: each case goes red where mod/index.ts leaves one of its parts out.
import { expect, mock, test } from 'claude-code/testing'
import { answerFrom, data, held, logged, makeCaller, me, recorded, worked } from './caller.ts'

const now = Date.UTC(2026, 0, 2, 3, 4, 5)

test('the mod registers its tools with their fields, answers one, logs the week and steps back', async ($, on) => {
  const mine = { conversations: [{ id: me, title: null, since: recorded.createdAt }] }
  const engine = makeCaller(worked(me, mine))
  answerFrom(engine, on, me)
  mock.env(on, { HOME: '/home/ada' })
  mock.clock(on, { now })
  const tools: { name: string; description?: string; inputSchema?: object }[] = []
  on('tool.register', (_$, e) => {
    tools.push(e)
    return { deny: 'it is only listed' }
  })
  const said: string[] = []
  on('session.append', (_$, e) => {
    said.push(JSON.stringify(e))
    return { deny: 'it is only listed' }
  })

  await $.session.start({ cwd: '/shop', surface: null, isInteractive: true })
  expect(tools.map(({ name }) => name)).toEqual(['begin', 'open', 'status', 'doctor', 'config', 'override'])
  expect(tools.find(({ name }) => name === 'override')).toMatchObject({
    description: 'Passes the next refusal by rule, once',
    inputSchema: { required: ['reason'] },
  })

  const { result, deny } = await $.tool.call({ tool: 'mcp__orchestra__config' })
  expect(deny).toBeUndefined()
  expect(result).toContain('usageStopPercent: 70 (default)')

  await $.session.measure({
    context: { tokens: 1, window: 1_000_000, percent: 0 },
    rateLimits: [{ kind: 'seven_day', percentUsed: 50, resetsAt: '2030-01-01T00:00:00.000Z' }],
    cost: { usd: 0 },
    changed: ['rateLimits'],
  })
  expect(logged(engine)).toEqual(['usage'])

  engine.files.set(held, JSON.stringify({ conversation: 'other', title: 'Shop 2', work: 'shop' }))
  await $.turn.start({ text: '', turnId: 'one' })
  expect(said.join()).toContain('This work goes on in')
})

test('beside the conversation that was cleared right before, a typed begin asks nothing', async ($, on) => {
  const given = worked('cleared')
  const line = { at: recorded.createdAt, kind: 'opened', session: 'shop-1', conversation: 'cleared' }
  const log = { [`${data}/shop/log/0001.jsonl`]: `${JSON.stringify(line)}\n` }
  const engine = makeCaller({ files: { ...given.files, ...log } })
  answerFrom(engine, on, me)
  mock.env(on, { HOME: '/home/ada' })
  mock.clock(on, { now })
  const asked: string[] = []
  on('tool.call', { tool: 'AskUserQuestion' }, (_$, e) => {
    asked.push(e.tool)
    return { deny: 'nobody answers' }
  })

  await $.session.end({ reason: 'clear', sessionId: 'cleared', resume: { id: 'cleared' } })
  const { exitCode } = await $.command.run({
    command: 'orchestra:do',
    args: 'begin',
    origin: { kind: 'composer' },
    presentation: { isFullscreen: false, columns: 80 },
  })
  expect([asked, exitCode]).toEqual([[], 0])
  expect(engine.files.get(held)).toContain(me)
})
