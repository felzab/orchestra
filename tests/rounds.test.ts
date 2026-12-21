// An agent's rounds: its dispatch is the first, and each message that starts it again after it has ended opens the next,
// but the program's own send-back. The heading of each message, the record and the report's file name the same round.
import type {
  AgentInfo,
  AgentReportInput,
  AgentSpawnInput,
  AgentSpawnResult,
  EngineInterface,
  SessionSendArgs,
  ToolCallInput,
  ToolCallResult,
} from 'claude-code'
import { expect, test } from 'claude-code/testing'
import { reportFile } from '../mod/core/paths.ts'
import type { JsonObject } from '../mod/core/types.ts'
import { answerSpawn } from '../mod/events/dispatch.ts'
import { answerReport } from '../mod/events/end.ts'
import { answerMessage } from '../mod/events/messages.ts'
import { answerCall } from '../mod/ops/do.ts'
import { makeRegistry } from '../mod/ops/registry.ts'
import { endTexts } from '../mod/text/report.ts'
import { callOf, data, makeCaller, me, run, worked } from './caller.ts'

const shop = `${data}/shop`
const agentId = 'a0000000000000001'
const recordPath = `${shop}/agents/S1-BUILD.json`
const messages = `${shop}/messages/S1-BUILD.md`

/** The plan, with the item S1 and no requirement. */
const plan = {
  format: 1,
  sessions: [],
  requirements: [],
  items: [{ id: 'S1', title: 'The cart', paths: ['src/cart.ts'], requirements: [], premises: [] }],
}

/** A writer's report with nothing in its lists. */
const given: JsonObject = {
  status: 'done',
  summary: 'The cart is built.',
  done: [],
  requirements: [],
  findings: [],
  questions: [],
  notVerified: [],
  wrongInBrief: [],
  besides: [],
  notTested: [],
  riskiestLine: 'src/cart.ts :: total',
}

const provider = { plugin: 'orchestra@inline', tier: 'user' } as const

const going = <E, R>(goOn: (e: E) => Promise<R>) => ({
  signal: new AbortController().signal,
  budget: { remainingMs: 40_000 },
  know: () => undefined,
  goOn,
})

/**
 * The work `shop`, held by this conversation, in which S1-BUILD has run its first round as `agentId`, with the record's
 * fields given. Claude Code lists the agent with `status`, which its start sets to running. A message Claude Code delivers
 * to an agent that has ended starts it again through the spawn's handler, as the program's own send-back does.
 */
function folderOf(change: object = {}) {
  const index = {
    agentId,
    workspace: '/shop',
    work: 'shop',
    name: 'S1-BUILD',
    type: 'orchestra:writer',
    session: 'shop-1',
    conversation: me,
    dispatchedAt: '2026-01-02T03:04:05+00:00',
  }
  const helper = { name: 'S1-BUILD', session: 'shop-1', state: 'running', report: null, agentId, item: 'S1', rounds: 1 }
  const engine = makeCaller({
    files: {
      ...worked(me).files,
      [`${shop}/plan.json`]: JSON.stringify(plan),
      [`${data}/started/${agentId}.json`]: JSON.stringify(index),
      [recordPath]: JSON.stringify({ ...helper, ...change }),
    },
  })
  const agent = { status: 'running' as AgentInfo['status'] }
  const sent: SessionSendArgs[] = []
  /** Starts the agent again with this text, as Claude Code does where it ended, through the handler. */
  const restart = async (prompt: string): Promise<void> => {
    if (agent.status === 'running') return
    const e = {
      tool_use_id: 'u2',
      prompt,
      description: 'build of S1',
      subagentType: 'orchestra:writer',
      provider,
      parentModel: 'claude-opus-5-5',
      background: true,
      fork: false,
      resume: { agentId },
    } as AgentSpawnInput
    const goOn = (): Promise<AgentSpawnResult> => Promise.resolve({ model: 'claude-opus-5-5', agentId })
    await answerSpawn($, e, going(goOn), [])
    agent.status = 'running'
  }
  const $: EngineInterface = {
    ...engine.$,
    session: {
      ...engine.$.session,
      redact: (text: string) => Promise.resolve(text),
      // Claude Code passes the program's own send to its hook on `SendMessage` too, as the program's.
      send: async (args: SessionSendArgs) => {
        sent.push(args)
        const e = { tool: 'SendMessage', tool_use_id: 'u3', to: 'S1-BUILD', summary: 'a message', message: args.text }
        const goOn = async (): Promise<ToolCallResult> => {
          await restart(args.text)
          return { result: { success: true } }
        }
        await answerMessage($, e as unknown as ToolCallInput, going(goOn), { plugin: 'orchestra' })
        return { isDelivered: true }
      },
    },
    prompt: { submit: ({ text }: { text: string }) => Promise.resolve({ text }) },
    agent: {
      list: () =>
        Promise.resolve([
          { id: agentId, name: 'S1-BUILD', status: agent.status, type: 'orchestra:writer' } as AgentInfo,
        ]),
    },
  } as unknown as EngineInterface
  return { ...engine, $, agent, sent, restart }
}

type Folder = ReturnType<typeof folderOf>

/** Whose call the hook sees, as `next.origin` names it: the coordinator's is Claude Code's own. */
const engineOrigin = { plugin: 'engine' }

/** The coordinator's message to S1-BUILD through the handler, which Claude Code delivers. */
async function message(folder: Folder, text: string): Promise<void> {
  const e = { tool: 'SendMessage', tool_use_id: 'u1', to: 'S1-BUILD', summary: 'a message', message: text }
  const goOn = async (): Promise<ToolCallResult> => {
    await folder.restart(text)
    return { result: { success: true } }
  }
  await answerMessage(folder.$, e as unknown as ToolCallInput, going(goOn), engineOrigin)
}

/** The agent's call of `report`. */
const report = (folder: Folder) =>
  answerCall(folder.$, makeRegistry(folder.$), { ...callOf('report', 'agent', given), input: given }, run)

/** The agent's end through the handler, which Claude Code lists as completed from then on. */
async function end(folder: Folder) {
  folder.agent.status = 'completed'
  const e = { agentId, subagentType: 'orchestra:writer', status: 'completed', provider, text: 'Done.' }
  const goOn = (input: AgentReportInput) => Promise.resolve({ text: input.text })
  return answerReport(folder.$, e as unknown as AgentReportInput, going(goOn), [])
}

const recordOf = (folder: Folder): Record<string, unknown> =>
  JSON.parse(folder.files.get(recordPath) ?? '{}') as Record<string, unknown>

/** The round of each heading of the messages file, in its order. */
const headedRounds = (folder: Folder): number[] =>
  [...(folder.files.get(messages) ?? '').matchAll(/^## .* · round (\d+) · /gm)].map(([, round]) => Number(round))

const reportsOf = (folder: Folder): string[] =>
  [...folder.files.keys()].filter((path) => path.startsWith(`${shop}/reports/`) && path.endsWith('.json')).sort()

test('a message to an agent that runs is delivered into its round and opens none', async () => {
  const folder = folderOf()
  await message(folder, 'Mind the tax.')
  expect([headedRounds(folder), recordOf(folder).rounds]).toEqual([[1], 1])
  await report(folder)
  expect(reportsOf(folder)).toEqual([reportFile(shop, 'S1-BUILD', 1)])
})

test('three messages after its ends make rounds 2 to 4, each with its own heading, record and report file', async () => {
  const folder = folderOf()
  await report(folder)
  await end(folder)
  for (const round of [2, 3, 4]) {
    await message(folder, `Round ${String(round)}: go on.`)
    expect([round, headedRounds(folder).at(-1), recordOf(folder).rounds]).toEqual([round, round, round])
    const filed = await report(folder)
    expect(filed.text).toContain(`round ${String(round)}`)
    await end(folder)
    expect(recordOf(folder)).toMatchObject({ state: 'reported', rounds: round })
  }
  expect(reportsOf(folder)).toEqual([1, 2, 3, 4].map((round) => reportFile(shop, 'S1-BUILD', round)))
})

test("the program's own send-back is part of the round it ended, and opens none", async () => {
  const folder = folderOf()
  await report(folder)
  await end(folder)
  await message(folder, 'Round 2: go on.')
  // The agent ends without its report, and is sent back once.
  expect(await end(folder)).toHaveProperty('consumed')
  expect(folder.sent).toEqual([{ to: { agentId }, text: endTexts.callReport }])
  expect(recordOf(folder)).toMatchObject({ rounds: 2, isSentBack: true })
  // The messages file keeps the coordinator's messages alone.
  expect(headedRounds(folder)).toEqual([2])
  await report(folder)
  await end(folder)
  expect(recordOf(folder)).toMatchObject({ state: 'reported', rounds: 2 })
  expect(reportsOf(folder)).toEqual([1, 2].map((round) => reportFile(shop, 'S1-BUILD', round)))
})

test('the marks an end that never settled left standing are taken back as a message opens the next round', async () => {
  // A hook beneath took the end after the send-back, or after a call of `report` broke, so nothing settled the round.
  for (const marked of ['isSentBack', 'reportFaulted'] as const) {
    const folder = folderOf(marked === 'isSentBack' ? { isSentBack: true } : {})
    if (marked === 'reportFaulted')
      await folder.$.state.set({ plugin: 'orchestra', key: 'reportFaulted', id: agentId }, true)
    folder.agent.status = 'completed'
    await message(folder, 'Round 2: go on.')
    expect([marked, recordOf(folder).rounds]).toEqual([marked, 2])
    // Its next end without a report is sent back, and not filed as it stands.
    expect([marked, await end(folder)]).toEqual([marked, { consumed: endTexts.sentBack('S1-BUILD') }])
    expect(folder.sent).toEqual([{ to: { agentId }, text: endTexts.callReport }])
  }
})

test("one agent's mark that a call of report broke is its own, and another agent's end is sent back", async () => {
  const folder = folderOf()
  await folder.$.state.set({ plugin: 'orchestra', key: 'reportFaulted', id: 'a0000000000000002' }, true)
  expect(await end(folder)).toEqual({ consumed: endTexts.sentBack('S1-BUILD') })
  expect(folder.files.has(reportFile(shop, 'S1-BUILD', 1))).toBe(false)
})
