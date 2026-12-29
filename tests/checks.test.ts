// What is written down of an agent that checks, as Claude Code tells of it.
import type { AgentReportInput, AgentSpawnInput } from 'claude-code'
import { expect, test } from 'claude-code/testing'
import { sendAgent, takeReport } from '../mod/events/checks.ts'
import { end } from '../mod/ops/end.ts'
import { checkTexts } from '../mod/text/check.ts'
import { data, inProject, makeCaller } from './caller.ts'

const provider = { plugin: 'orchestra@inline', tier: 'user' } as const
const spawned: AgentSpawnInput = {
  tool_use_id: 'u1',
  prompt: 'Look at it.',
  description: 'Check',
  subagentType: 'orchestra:check',
  provider,
  parentModel: 'claude-opus-5-6',
  background: true,
  fork: false,
}
/** As a command of the agent's own ends, for which it waited. */
const woken: AgentSpawnInput = { ...spawned, tool_use_id: '', prompt: '<task-notification>', resume: { agentId: 'a1' } }
const started = () => Promise.resolve({ model: 'claude-opus-5-6', agentId: 'a1' })

function checked() {
  const engine = inProject(makeCaller({ work: {} }))
  const report = (text: string, change: Partial<AgentReportInput> = {}) =>
    takeReport(engine.$, { agentId: 'a1', subagentType: 'orchestra:check', provider, status: 'completed', text, ...change })
  const filed = () => engine.files.get(`${data}/works/shop/reports/a1.1.md`)
  const looks = () => engine.record().checks.flatMap((check) => check.looks)
  return { ...engine, report, filed, looks }
}

test('an agent that waited for a command goes on with the same look, and the longer of its answers stands first', async () => {
  const { $, report, filed, looks } = checked()
  await sendAgent($, spawned, started)
  await report('I wait for the tests.')
  expect(looks()).toMatchObject([{ status: 'completed' }])
  await sendAgent($, woken, started)
  expect(looks()).toMatchObject([{ status: null, answeredAt: null }])
  await report('The till is wrong, and so is the list of what was sold.')
  expect(looks()).toMatchObject([{ status: 'completed' }])
  expect(filed()).toBe('The till is wrong, and so is the list of what was sold.\n\n---\n\nI wait for the tests.\n')
})

test('an answer that comes before the start is written down belongs to that look', async () => {
  const { $, report, filed, looks } = checked()
  let answered: Promise<void> | undefined
  await sendAgent($, spawned, () => {
    answered = report('The till is right.')
    return started()
  })
  await answered
  expect(looks()).toMatchObject([{ status: 'completed' }])
  expect(filed()).toBe('The till is right.\n')
})

test('an agent that failed, was stopped or handed over nothing has looked at nothing, and the end asks for a check', async () => {
  for (const [text, status, kept] of [
    ['', 'failed', 'failed'],
    ['Half of it.', 'stopped', 'stopped'],
    [' ', 'completed', 'failed'],
    ['The subagent ended without delivering a report. It said: hm', 'completed', 'failed'],
  ] as const) {
    const { $, agents, report, filed, looks } = checked()
    await sendAgent($, spawned, started)
    await report(text, { status })
    agents.push({ id: 'a1', type: 'orchestra:check', status: 'idle' })
    expect([looks()[0]?.status, filed()]).toEqual([kept, undefined])
    const { isDone, text: said } = await end($, {})
    expect([isDone, said.startsWith(checkTexts.notChecked(''))]).toEqual([false, true])
  }
})

test('the errand of an agent is told by the line behind its order, and no other agent is written down', async () => {
  for (const [line, errand] of [
    ['', 'all'],
    ['\nMake this happen: the till loses money.', 'harm'],
    ['\nHow is it made?', 'made'],
  ] as const) {
    const { $, record } = checked()
    await sendAgent($, { ...spawned, prompt: `Look at it.${line}` }, started)
    await sendAgent($, { ...spawned, subagentType: 'Explore' }, () =>
      Promise.resolve({ model: 'claude-opus-5-6', agentId: 'a2' }),
    )
    expect(record().checks.map((check) => [check.agentId, check.errand])).toEqual([['a1', errand]])
  }
})
