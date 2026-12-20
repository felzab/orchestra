// The messages between the coordinator and its agents: the file of each agent's, its question in the ledger, the one
// channel, and a fault that lets the message through.
import type { AgentInfo, EngineInterface, ToolCallInput, ToolCallResult } from 'claude-code'
import { expect, mock, test } from 'claude-code/testing'
import { timeAt } from '../mod/core/time.ts'
import type { GoingOn } from '../mod/core/types.ts'
import { answerMessage } from '../mod/events/messages.ts'
import { messageTexts } from '../mod/text/messages.ts'
import { answerFrom, data, faultsIn, makeCaller, me, worked } from './caller.ts'

const now = Date.UTC(2026, 0, 2, 3, 4, 5)
const at = timeAt(now)
const folder = `${data}/shop`
const ledger = `${folder}/ledger/0001.jsonl`
const fileOf = (name: string): string => `${folder}/messages/${name}.md`

const record = (name: string, agentId: string) =>
  JSON.stringify({ name, session: 'shop-1', state: 'running', report: null, agentId, rounds: 1 })

/** The work 'shop', held by this conversation, with its agents CART and SHELF, whose state `listed` gives. */
function shop(listed: Partial<Record<string, AgentInfo['status']>> = {}, files: Readonly<Record<string, string>> = {}) {
  const engine = makeCaller({
    now,
    files: {
      ...worked(me).files,
      [`${folder}/agents/CART.json`]: record('CART', 'a1'),
      [`${folder}/agents/SHELF.json`]: record('SHELF', 'a2'),
      ...files,
    },
  })
  const agents = Object.entries(listed).map(([id, status]) => ({ id, status }))
  const $ = { ...engine.$, agent: { list: () => Promise.resolve(agents) } } as unknown as EngineInterface
  return { ...engine, $ }
}

/** The rest of the chain, which counts each call that reaches it and answers as Claude Code does. */
function beneath() {
  const passed: ToolCallInput[] = []
  const run: GoingOn<ToolCallInput, ToolCallResult> = {
    signal: new AbortController().signal,
    budget: { remainingMs: 40_000 },
    know: () => undefined,
    goOn: (e) => {
      passed.push(e)
      return Promise.resolve({ result: 'queued' })
    },
  }
  return { passed, run }
}

const send = (to: string, message: string, agentId?: string): ToolCallInput => ({
  tool: 'SendMessage',
  tool_use_id: 'u1',
  to,
  summary: 'a message',
  message,
  ...(agentId === undefined ? {} : { agentId }),
})

const openIn = (files: Map<string, string>): unknown[] => {
  const lines = (files.get(ledger) ?? '').split('\n').filter((line) => line !== '')
  const parsed = lines.map((line) => JSON.parse(line) as { id: string; event: string })
  const closed = new Set(parsed.filter((line) => line.event === 'close').map((line) => line.id))
  return parsed.filter((line) => line.event === 'open' && !closed.has(line.id))
}

test("an agent's question to main stands in its file and opens an entry, which the coordinator's answer closes", async () => {
  const engine = shop({ a1: 'running' })
  const question = 'Which colour do you want?'
  const asked = beneath()
  const asking = send('main', question, 'a1')
  expect(await answerMessage(engine.$, asking, asked.run)).toEqual({ result: 'queued' })
  expect(asked.passed).toEqual([asking])
  const heading = `## ${at} · round 1 · CART to the coordinator`
  expect(engine.files.get(fileOf('CART'))).toBe(`${heading}\n\n${question}\n`)
  expect(openIn(engine.files)).toEqual([
    { id: 'L-1', at, event: 'open', kind: 'question', text: question, holder: 'coordinator', agent: 'CART' },
  ])

  // The agent has ended meanwhile, so the answer starts its second round. Each character stands as it was sent.
  const shut = shop({ a1: 'completed' }, Object.fromEntries(engine.files))
  const answer = 'Blue — "navy",\n## not a heading\n\ttabbed  \r\nand a last line\n\n'
  const answered = beneath()
  const answering = send('CART', answer)
  expect(await answerMessage(shut.$, answering, answered.run)).toEqual({ result: 'queued' })
  expect(answered.passed).toEqual([answering])
  const reply = `## ${at} · round 2 · the coordinator to CART\n\n${answer}\n`
  expect(shut.files.get(fileOf('CART'))).toBe(`${heading}\n\n${question}\n\n${reply}`)
  expect(openIn(shut.files)).toEqual([])
  expect(shut.files.get(ledger)).toContain(messageTexts.answered(at))
})

test("an agent's message to anyone but main is refused with the line's words and stands in no file", async () => {
  const engine = shop({ a1: 'running', a2: 'running' })
  const before = [...engine.files]
  for (const to of ['SHELF', 'a2', 'helper', 'Main']) {
    const { passed, run } = beneath()
    const answer = await answerMessage(engine.$, send(to, 'Take the shelf.', 'a1'), run)
    expect(answer).toEqual({ deny: messageTexts.oneChannel })
    expect(passed).toEqual([])
  }
  expect(messageTexts.oneChannel).toContain('message the coordinator, by `SendMessage` to `main`')
  expect([...engine.files]).toEqual(before)
})

test('a question the ledger cannot take reaches the coordinator with the line that keeps it out', async () => {
  const engine = shop({ a1: 'running' }, { [ledger]: '{"id":\n' })
  const question = 'May I delete the old cart?'
  const { passed, run } = beneath()
  await answerMessage(engine.$, send('main', question, 'a1'), run)
  expect(passed).toHaveLength(1)
  const [sent] = passed as unknown as { message: string }[]
  expect(sent?.message.startsWith(`${question}\n\n[Orchestra: this question was not entered in the ledger.`)).toBe(true)
  expect(sent?.message).toContain(`${ledger}, line 1,`)
  expect(engine.files.get(fileOf('CART'))).toContain(`\n\n${question}\n`)
  expect(engine.files.get(ledger)).toBe('{"id":\n')
})

test('a message that no agent of the work sends or receives goes on as it came, and nothing is written', async () => {
  const engine = shop({ a1: 'running' })
  const before = [...engine.files]
  for (const call of [send('helper', 'Look here.'), send('a1', 'Go on.', 'a9'), send('CART', 'Elsewhere.', 'a9')]) {
    const { passed, run } = beneath()
    await answerMessage(engine.$, call, run)
    expect(passed).toEqual([call])
  }
  // Where this conversation holds no work, an agent's record names nobody either.
  const other = shop({ a1: 'running' }, worked('other').files)
  const { passed, run } = beneath()
  await answerMessage(other.$, send('helper', 'Look here.', 'a1'), run)
  expect(passed).toHaveLength(1)
  expect([...engine.files]).toEqual(before)
  expect(other.steps).toEqual([])
})

test('a throw in the handler lets the message through once, with one fault, while the stop stands', async ($, on) => {
  // The person's stop holds no message to an agent that runs, so it lets a message through on a fault too.
  const files = { ...Object.fromEntries(shop().files), ...worked(me, { stoppedAt: at }).files }
  const engine = makeCaller({ files })
  answerFrom(engine, on, me)
  mock.env(on, { HOME: '/home/ada' })
  mock.clock(on, { now })
  on('agent.list', () => {
    throw new Error('planted')
  })
  let reached = 0
  on('tool.call', { tool: 'SendMessage' }, () => {
    reached += 1
    return { result: 'queued' }
  })

  const sent = await $.tool.call({ tool: 'SendMessage', to: 'CART', message: 'Go on.' })
  expect([sent.result, reached]).toEqual(['queued', 1])
  const [fault = ''] = faultsIn(engine)
  expect(faultsIn(engine)).toHaveLength(1)
  expect(engine.files.get(fault)).toContain('"count": 1')
})
