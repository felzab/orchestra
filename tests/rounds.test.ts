// An agent's rounds: its dispatch is the first, and each message that starts it again after it has ended opens the next. The
// heading of each message, the record and the report's file name the same round.
import type {
  AgentInfo,
  AgentReportInput,
  AgentSpawnInput,
  AgentSpawnResult,
  EngineInterface,
  ToolCallInput,
  ToolCallResult,
} from 'claude-code'
import { expect, test } from 'claude-code/testing'
import { reportFile } from '../mod/core/paths.ts'
import { answerSpawn } from '../mod/events/dispatch.ts'
import { answerReport } from '../mod/events/end.ts'
import { answerMessage } from '../mod/events/messages.ts'
import { makeRegistry, startSteps } from '../mod/ops/registry.ts'
import { data, makeCaller, me, worked } from './caller.ts'

const shop = `${data}/shop`
const agentId = 'a0000000000000001'
const recordPath = `${shop}/agents/CHECK.json`
const messages = `${shop}/messages/CHECK.md`

const provider = { plugin: 'orchestra@inline', tier: 'user' } as const

const going = <E, R>(goOn: (e: E) => Promise<R>) => ({
  signal: new AbortController().signal,
  budget: { remainingMs: 40_000 },
  know: () => undefined,
  goOn,
})

/**
 * The work `shop`, held by this conversation, in which CHECK has run its first round as `agentId`, with the record's
 * fields given. Claude Code lists the agent with `status`, which its start sets to running. A message Claude Code delivers
 * to an agent that has ended starts it again through the spawn's handler.
 */
function folderOf(change: object = {}, session: Parameters<typeof worked>[1] = {}) {
  const index = {
    agentId,
    workspace: '/shop',
    work: 'shop',
    name: 'CHECK',
    type: 'general-purpose',
    session: 'shop-1',
    conversation: me,
    dispatchedAt: '2026-01-02T03:04:05+00:00',
  }
  const helper = { name: 'CHECK', session: 'shop-1', state: 'running', report: null, agentId, item: 'shop-1', rounds: 1 }
  const engine = makeCaller({
    files: {
      ...worked(me, session).files,
      [`${data}/started/${agentId}.json`]: JSON.stringify(index),
      [recordPath]: JSON.stringify({ ...helper, ...change }),
    },
  })
  const agent = { status: 'running' as AgentInfo['status'] }
  const spawned: AgentSpawnResult[] = []
  /**
   * Starts the agent again with this text, as Claude Code does where it ended or waits for its own work, through the
   * handler with the registry's holds.
   */
  const restart = async (prompt: string): Promise<void> => {
    if (agent.status === 'running') return
    const e = {
      tool_use_id: 'u2',
      prompt,
      description: 'check of shop-1',
      subagentType: 'general-purpose',
      provider,
      parentModel: 'claude-opus-5-5',
      background: true,
      fork: false,
      resume: { agentId },
    } as AgentSpawnInput
    const goOn = (): Promise<AgentSpawnResult> => Promise.resolve({ model: 'claude-opus-5-5', agentId })
    const result = await answerSpawn($, e, going(goOn), makeRegistry($).dispatchHolds, startSteps($))
    spawned.push(result)
    if (result.agentId !== undefined) agent.status = 'running'
  }
  const $: EngineInterface = {
    ...engine.$,
    prompt: { submit: ({ text }: { text: string }) => Promise.resolve({ text }) },
    tool: { ...engine.$.tool, call: () => Promise.resolve({ result: { pushSent: false }, text: 'Not sent.' }) },
    agent: {
      list: () =>
        Promise.resolve([
          { id: agentId, name: 'CHECK', status: agent.status, type: 'general-purpose' } as AgentInfo,
        ]),
    },
  } as unknown as EngineInterface
  return { ...engine, $, agent, spawned, restart }
}

type Folder = ReturnType<typeof folderOf>

/** The coordinator's message to CHECK through the handler, which Claude Code delivers. */
async function message(folder: Folder, text: string): Promise<void> {
  const e = { tool: 'SendMessage', tool_use_id: 'u1', to: 'CHECK', summary: 'a message', message: text }
  const goOn = async (): Promise<ToolCallResult> => {
    await folder.restart(text)
    return { result: { success: true } }
  }
  await answerMessage(folder.$, e as unknown as ToolCallInput, going(goOn))
}

/** The agent's end through the handler, which Claude Code lists as completed from then on, or with the status given. */
async function end(folder: Folder, status: AgentInfo['status'] = 'completed') {
  folder.agent.status = status
  const e = { agentId, subagentType: 'general-purpose', status: 'completed', provider, text: 'Done.' }
  const goOn = (input: AgentReportInput) => Promise.resolve({ text: input.text })
  return answerReport(folder.$, e as unknown as AgentReportInput, going(goOn))
}

const recordOf = (folder: Folder): Record<string, unknown> =>
  JSON.parse(folder.files.get(recordPath) ?? '{}') as Record<string, unknown>

/** The round of each heading of the messages file, in its order. */
const headedRounds = (folder: Folder): number[] =>
  [...(folder.files.get(messages) ?? '').matchAll(/^## .* · round (\d+) · /gm)].map(([, round]) => Number(round))

const reportsOf = (folder: Folder): string[] =>
  [...folder.files.keys()].filter((path) => path.startsWith(`${shop}/reports/`) && path.endsWith('.json')).sort()

test('a message to an agent that runs opens no round, and one after its end the next, with its heading, record and report file', async () => {
  const folder = folderOf()
  await message(folder, 'Mind the tax.')
  expect([headedRounds(folder), recordOf(folder).rounds]).toEqual([[1], 1])
  await end(folder)
  for (const round of [2, 3]) {
    await message(folder, `Round ${String(round)}: go on.`)
    expect([round, headedRounds(folder).at(-1), recordOf(folder).rounds]).toEqual([round, round, round])
    await end(folder)
    expect(recordOf(folder)).toMatchObject({ state: 'reported', rounds: round })
  }
  expect(reportsOf(folder)).toEqual([1, 2, 3].map((round) => reportFile(shop, 'CHECK', round)))
  // By these lines `end` tells what a round was asked about.
  const messaged = linesOf(folder, log).filter(({ kind }) => kind === 'messaged')
  expect(messaged).toMatchObject([2, 3].map((round) => ({ agent: 'CHECK', round })))
})

// An agent that waits for its own background work

const ledger = `${shop}/ledger/0001.jsonl`
const log = `${shop}/log/0001.jsonl`

const linesOf = (folder: Folder, path: string): Record<string, unknown>[] =>
  (folder.files.get(path) ?? '')
    .split('\n')
    .filter((line) => line !== '')
    .map((line) => JSON.parse(line) as Record<string, unknown>)
const stoppedAt = '2026-01-02T03:10:00+00:00'
/** How Claude Code wakes an agent whose background command is done. */
const wake = '<task-notification>\n<task-id>b1</task-id>\n<status>completed</status>\n</task-notification>'

test('a message to an agent that waits for its own work, and the wake of it, keep it in its round, under a stop and a switch too', async () => {
  for (const session of [{}, { stoppedAt }, { stoppedAt, isSwitching: true }]) {
    const said = JSON.stringify(session)
    const folder = folderOf({ state: 'reported' }, session)
    for (const start of [() => message(folder, 'Mind the tax.'), () => folder.restart(wake)]) {
      folder.agent.status = 'waiting'
      await start()
      expect(folder.spawned.at(-1), said).toEqual({ model: 'claude-opus-5-5', agentId })
      expect(recordOf(folder), said).toMatchObject({ state: 'running', rounds: 1 })
    }
    expect(headedRounds(folder), said).toEqual([1])
    expect(folder.files.get(ledger), said).toBeUndefined()
    await end(folder)
    expect(reportsOf(folder), said).toEqual([reportFile(shop, 'CHECK', 1)])
  }
})
