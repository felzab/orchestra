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
import { readFacts, succeedsIn } from '../mod/core/order.ts'
import { reportFile } from '../mod/core/paths.ts'
import type { Helper } from '../mod/core/records.ts'
import type { DispatchHold, JsonObject } from '../mod/core/types.ts'
import { answerSpawn } from '../mod/events/dispatch.ts'
import { answerReport } from '../mod/events/end.ts'
import { answerMessage } from '../mod/events/messages.ts'
import { answerCall } from '../mod/ops/do.ts'
import { makeRegistry, startSteps, stopWords } from '../mod/ops/registry.ts'
import { briefTexts } from '../mod/text/brief.ts'
import { endTexts } from '../mod/text/report.ts'
import { restedWriterTexts } from '../mod/text/rested-writer.ts'
import { agentFiles, callOf, data, makeCaller, me, run, worked } from './caller.ts'
import { type Reviewed, reviewed } from './reviewed.ts'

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
  checks: [],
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
function folderOf(change: object = {}, session: Parameters<typeof worked>[1] = {}, holds?: readonly DispatchHold[]) {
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
      ...worked(me, session).files,
      [`${shop}/plan.json`]: JSON.stringify(plan),
      [`${data}/started/${agentId}.json`]: JSON.stringify(index),
      [recordPath]: JSON.stringify({ ...helper, ...change }),
    },
  })
  const agent = { status: 'running' as AgentInfo['status'] }
  const sent: SessionSendArgs[] = []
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
      description: 'build of S1',
      subagentType: 'orchestra:writer',
      provider,
      parentModel: 'claude-opus-5-5',
      background: true,
      fork: false,
      resume: { agentId },
    } as AgentSpawnInput
    const goOn = (): Promise<AgentSpawnResult> => Promise.resolve({ model: 'claude-opus-5-5', agentId })
    const result = await answerSpawn($, e, going(goOn), holds ?? makeRegistry($).dispatchHolds, startSteps($))
    spawned.push(result)
    if (result.agentId !== undefined) agent.status = 'running'
  }
  const $: EngineInterface = {
    ...engine.$,
    session: {
      ...engine.$.session,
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
    tool: { ...engine.$.tool, call: () => Promise.resolve({ result: { pushSent: false }, text: 'Not sent.' }) },
    agent: {
      list: () =>
        Promise.resolve([
          { id: agentId, name: 'S1-BUILD', status: agent.status, type: 'orchestra:writer' } as AgentInfo,
        ]),
    },
  } as unknown as EngineInterface
  return { ...engine, $, agent, sent, spawned, restart }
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

/** The agent's end through the handler, which Claude Code lists as completed from then on, or with the status given. */
async function end(folder: Folder, status: AgentInfo['status'] = 'completed') {
  folder.agent.status = status
  const e = { agentId, subagentType: 'orchestra:writer', status: 'completed', provider, text: 'Done.' }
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
  await report(folder)
  await end(folder)
  for (const round of [2, 3]) {
    await message(folder, `Round ${String(round)}: go on.`)
    expect([round, headedRounds(folder).at(-1), recordOf(folder).rounds]).toEqual([round, round, round])
    const filed = await report(folder)
    expect(filed.text).toContain(`round ${String(round)}`)
    await end(folder)
    expect(recordOf(folder)).toMatchObject({ state: 'reported', rounds: round })
  }
  expect(reportsOf(folder)).toEqual([1, 2, 3].map((round) => reportFile(shop, 'S1-BUILD', round)))
  // By these lines `land` tells when the last round began.
  const messaged = linesOf(folder, log).filter(({ kind }) => kind === 'messaged')
  expect(messaged).toMatchObject([2, 3].map((round) => ({ agent: 'S1-BUILD', round })))
})

test("the program's own send-back is part of the round it ended, and opens none", async () => {
  const folder = folderOf()
  // The mark that a call of report broke is each agent's own, so this one keeps no other agent from being sent back.
  await folder.$.state.set({ plugin: 'orchestra', key: 'reportFaulted', id: 'a0000000000000002' }, true)
  await report(folder)
  await end(folder)
  await message(folder, 'Round 2: go on.')
  // The agent ends without its report, and is sent back once.
  expect(await end(folder)).toEqual({ consumed: endTexts.sentBack('S1-BUILD') })
  expect(folder.sent).toEqual([{ to: { agentId }, text: endTexts.callReport }])
  expect(recordOf(folder)).toMatchObject({ rounds: 2, isSentBack: true })
  const isSentBack = ({ kind }: Record<string, unknown>): boolean => kind === 'sentBack'
  expect(linesOf(folder, log).filter(isSentBack)).toMatchObject([{ agent: 'S1-BUILD', round: 2 }])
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

test('the send-back of an agent that waits for its own work is refused, and its record reads running with no mark', async () => {
  const folder = folderOf()
  // Its turn ended while its command runs on, which Claude Code lists as waiting.
  expect(await end(folder, 'waiting')).toEqual({ consumed: endTexts.sentBack('S1-BUILD') })
  expect(folder.sent).toEqual([{ to: { agentId }, text: endTexts.callReport }])
  expect(folder.spawned).toEqual([{ deny: endTexts.waitsForItsWork('S1-BUILD') }])
  expect(recordOf(folder)).toMatchObject({ state: 'running', isSentBack: false, rounds: 1 })
  // Nothing was sent back, so the log says nothing of it.
  expect(linesOf(folder, log)).toEqual([])
})

test('a message to an agent that waits for its own work, and the wake of it, keep it in its round, under a stop and a switch too', async () => {
  for (const session of [{}, { stoppedAt }, { stoppedAt, isSwitching: true }]) {
    const said = JSON.stringify(session)
    // Under a plain stop its first end was recorded as ended.
    const folder = folderOf({ state: 'ended' }, session)
    for (const start of [() => message(folder, 'Mind the tax.'), () => folder.restart(wake)]) {
      folder.agent.status = 'waiting'
      await start()
      expect(folder.spawned.at(-1), said).toEqual({ model: 'claude-opus-5-5', agentId })
      expect(recordOf(folder), said).toMatchObject({ state: 'running', rounds: 1 })
    }
    expect(headedRounds(folder), said).toEqual([1])
    expect(folder.files.get(ledger), said).toBeUndefined()
    await report(folder)
    expect(reportsOf(folder), said).toEqual([reportFile(shop, 'S1-BUILD', 1)])
  }
})

test('under a switch the send-back passes the stop, and the round goes on to its report', async () => {
  const folder = folderOf({}, { stoppedAt, isSwitching: true })
  expect(await end(folder)).toEqual({ consumed: endTexts.sentBack('S1-BUILD') })
  expect(folder.spawned).toEqual([{ model: 'claude-opus-5-5', agentId }])
  expect(recordOf(folder)).toMatchObject({ state: 'running', isSentBack: true, rounds: 1 })
  await report(folder)
  const last = await end(folder)
  expect(last.text).toContain(endTexts.lastEnded(stopWords().steps))
  expect(folder.files.get(ledger)).toBeUndefined()
})

// A writer whose conversation is dear to wake

interface Rest {
  readonly tokenCount?: number
  readonly minutesAgo?: number
  readonly listed?: 'ended' | 'dropped' | 'anew'
}

/**
 * Claude Code lists each agent as ended, S1-BUILD with a conversation of this size and its last request so long ago, any other
 * as a small one. Where it has dropped S1-BUILD, or lists it anew as it starts, the record holds the two figures.
 */
async function letRest(made: Reviewed, { tokenCount = 300_000, minutesAgo = 6, listed: how = 'ended' }: Rest = {}): Promise<void> {
  const now = await made.$.clock.now()
  if (how !== 'ended') {
    const path = `${shop}/agents/S1-BUILD.json`
    const lastEventAt = new Date(now - minutesAgo * 60_000).toISOString().replace(/\.\d+Z$/, '+00:00')
    made.files.set(path, JSON.stringify({ ...(JSON.parse(made.files.get(path) ?? '{}') as object), tokens: tokenCount, lastEventAt }))
  }
  const records = [...made.files].flatMap(([path, text]) => (path.startsWith(`${shop}/agents/`) ? [JSON.parse(text) as Helper] : []))
  const listed = records.map(({ name, agentId, type }) => ({
    ...{ id: agentId, name, status: 'completed', type },
    ...(name === 'S1-BUILD' ? { tokenCount, lastRequest: { at: now - minutesAgo * 60_000 } } : { tokenCount: 60_000, lastRequest: { at: now } }),
  }))
  const own = how === 'anew' ? listed.map((one) => (one.name === 'S1-BUILD' ? { ...one, tokenCount: 0, lastRequest: undefined } : one)) : listed
  const shown = how === 'dropped' ? own.filter(({ name }) => name !== 'S1-BUILD') : own
  Object.assign(made.$, { agent: { list: () => Promise.resolve(shown) } })
}

/** A message through the handlers, of the coordinator's or of the agent `by`, and why it did not start the agent, or `null` where it did. */
async function sendTo(made: Reviewed, name: string, text: string, by?: string): Promise<string | null> {
  const { agentId } = JSON.parse(made.files.get(`${shop}/agents/${name}.json`) ?? '{}') as Helper
  let denied: string | null = null
  const goOn = async (): Promise<ToolCallResult> => {
    const e = { tool_use_id: 'u2', prompt: text, description: 'build of S1', subagentType: 'orchestra:writer', provider, background: true, fork: false, resume: { agentId } }
    const start = (): Promise<AgentSpawnResult> => Promise.resolve({ model: 'claude-opus-5-5', agentId: agentId ?? '' })
    const { deny } = await answerSpawn(made.$, e as unknown as AgentSpawnInput, going(start), makeRegistry(made.$).dispatchHolds, startSteps(made.$))
    denied = deny ?? null
    return { result: { success: deny === undefined, message: deny } }
  }
  const e = { tool: 'SendMessage', tool_use_id: 'u1', to: name, summary: 'a message', message: text, ...(by === undefined ? {} : { agentId: by }) }
  await made.pass()
  await answerMessage(made.$, e as unknown as ToolCallInput, going(goOn), engineOrigin)
  return denied
}

/** S1-BUILD has built S1, may change one file more than S1 names, and has reported. R1 has read it and found L-1. */
async function foundOnce(): Promise<Reviewed> {
  const made = await reviewed()
  const built = await made.build('S1-BUILD')
  const order = `${shop}/briefs/S1-BUILD.md`
  made.files.set(order, `${made.files.get(order) ?? ''}## ${briefTexts.paths}\n\n- \`src/S1.ts\`\n- \`src/more.ts\`\n`)
  await made.read(['R1'], built)
  await made.find('L-1', 'R1', { harm: 'A sale is lost.', proof: 'node till.js prints 0.' })
  await made.pass()
  return made
}
const ordersIn = ({ files }: Reviewed): string[] => [...files.keys()].filter((path) => path.startsWith(`${shop}/briefs/S1-FIX`))
const mendIt = 'Mend L-1, and leave the drawer alone.'
/** S1 stands in the plan with a requirement, so that `brief` would order a repair of it without a finding too. */
const planS1 = (made: Reviewed, more: object = {}): void => {
  const requirements = [{ id: 'REQ-1', statement: 'The till adds up.', source: 'sentence 1', proof: 'by test', kind: 'test' }]
  made.write('plan.json', { format: 1, sessions: [], requirements, items: [{ id: 'S1', title: 'The till', paths: ['src/S1.ts'], requirements: ['REQ-1'], premises: [], ...more }] })
}

/** The new writer goes out by its order and does what that says first, and its tree is given. */
function goOut(made: Reviewed, state: Helper['state'] = 'reported'): string {
  const [id, tree] = ['a-fix', '/shop/.claude/worktrees/agent-a-fix']
  const record = { job: 'fix', state, succeeds: 'S1-BUILD', dispatchedAt: made.now() } as const
  for (const [path, text] of Object.entries(agentFiles(id, 'S1-FIX', record))) made.files.set(path, text)
  made.git('/shop', 'worktree', 'add', '-b', `worktree-agent-${id}`, tree)
  made.git(tree, 'merge', '--no-ff', '--no-edit', 'worktree-agent-a1')
  return tree
}

test('a repair before the landing goes to a new writer where the one who built it has rested and its conversation is long, and any other message goes out', async () => {
  interface Case { readonly text?: string; readonly rest?: Rest; readonly before?: (made: Reviewed) => unknown; readonly by?: string; readonly isFresh?: true }
  const cases: Readonly<Record<string, Case>> = {
    // It was held back before, until the person allowed another round.
    'long and rested': { isFresh: true, before: (made) => { made.append('ledger/0001.jsonl', { id: 'L-2', at: made.now(), event: 'open', kind: 'message', text: 'Held.', holder: 'coordinator', trigger: 'rounds', agent: 'S1-BUILD' }) } },
    'the finding by its report and number': { isFresh: true, text: `Mend F1 of ${shop}/reports/R1.1.md, and leave the drawer alone.` },
    'long and rested, and listed no longer': { isFresh: true, rest: { listed: 'dropped' } },
    'long and rested, and listed anew as it starts': { isFresh: true, rest: { listed: 'anew' } },
    '200,000 tokens, and listed no longer': { rest: { tokenCount: 200_000, listed: 'dropped' } },
    'rested for two minutes, and listed no longer': { rest: { minutesAgo: 2, listed: 'dropped' } },
    '200,000 tokens': { rest: { tokenCount: 200_000 } },
    'rested for two minutes': { rest: { minutesAgo: 2 } },
    'an answer to its question': { text: 'Blue.', before: (made) => { planS1(made); made.append('ledger/0001.jsonl', { id: 'L-2', at: made.now(), event: 'open', kind: 'question', text: 'Which colour?', holder: 'coordinator', agent: 'S1-BUILD' }) } },
    'a landing that stopped': { text: 'Your branch meets a conflict: merge shop-1.', before: (made) => { planS1(made); made.log('notLanded', { agent: 'S1-BUILD' }) } },
    // Its file holds the coordinator's messages alone, the last of which is an older one here.
    'a message of another agent': { by: 'a2', before: (made) => { made.files.set(`${shop}/messages/S1-BUILD.md`, `## 2026-01-02T03:04:05+00:00 · round 1 · the coordinator to S1-BUILD\n\n\`\`\`\nMend L-1.\n\`\`\`\n`) } },
    'it has not reported': { before: (made) => { made.write('agents/S1-BUILD.json', { ...(JSON.parse(made.files.get(`${shop}/agents/S1-BUILD.json`) ?? '{}') as object), state: 'ended' }) } },
    'the item has landed': { before: (made) => { planS1(made, { landed: made.began }) } },
  }
  for (const [name, { text = mendIt, rest, before, by, isFresh }] of Object.entries(cases)) {
    const made = await foundOnce()
    before?.(made)
    await letRest(made, rest)
    const said = await sendTo(made, 'S1-BUILD', text, by)
    expect([name, said === null, ordersIn(made).length]).toEqual([name, isFresh !== true, isFresh === true ? 1 : 0])
    if (isFresh !== true) continue
    expect(said).toContain(restedWriterTexts.startNew('S1-BUILD'))
    expect(said).toContain('"name": "S1-FIX"')
    expect([name, (await made.entries()).map(({ id }) => id)]).toEqual([name, ['L-1']])
    const order = made.files.get(`${shop}/briefs/S1-FIX.md`) ?? ''
    expect(readFacts(order, 'S1-FIX')).toMatchObject({ job: 'fix', item: 'S1', succeeds: 'S1-BUILD', findings: ['L-1'], paths: ['src/S1.ts', 'src/more.ts'] })
    for (const part of [briefTexts.mergeFirst('worktree-agent-a1'), briefTexts.earlierTree(made.treeOf('S1-BUILD')), 'node till.js prints 0.', restedWriterTexts.writtenTo('S1-BUILD'), text]) {
      expect([name, order.includes(part)]).toEqual([name, true])
    }
  }
})

test('the order of the new writer is given again until somebody has gone out with it, and a pass takes it back and sends the message', async () => {
  const made = await foundOnce()
  await letRest(made)
  await sendTo(made, 'S1-BUILD', mendIt)
  const again = await sendTo(made, 'S1-BUILD', 'Mend L-1, and the lamp too.')
  expect(again).toContain(restedWriterTexts.startWaiting('S1-BUILD'))
  expect(again).toContain('"name": "S1-FIX"')
  expect(ordersIn(made)).toHaveLength(1)
  await made.call('override', { reason: 'Only S1-BUILD knows why.' })
  expect(await sendTo(made, 'S1-BUILD', mendIt)).toBeNull()
  // Whoever is to take the work up later can.
  const [path = ''] = ordersIn(made)
  expect(succeedsIn(made.files.get(path) ?? '')).toBeNull()
})

test('once the new writer has gone out, a further finding for the one before does not wake that one, and what held the message closes', async () => {
  const made = await foundOnce()
  await letRest(made)
  await sendTo(made, 'S1-BUILD', mendIt)
  await made.find('L-2', 'R1')
  const further = 'Mend L-2 too.'
  made.raise(() => ({ stoppedAt: made.now() }))
  expect(await sendTo(made, 'S1-BUILD', further)).toContain('S1-BUILD waits in the ledger')
  expect((await made.entries()).map(({ id }) => id)).toEqual(['L-1', 'L-2', 'L-3'])
  made.raise(() => ({ stoppedAt: null }))
  goOut(made, 'running')
  await letRest(made)
  expect(await sendTo(made, 'S1-BUILD', further)).toContain(restedWriterTexts.takenUp('S1-BUILD', 'S1-FIX'))
  expect(JSON.parse(made.files.get(`${shop}/agents/S1-BUILD.json`) ?? '{}')).toMatchObject({ state: 'reported' })
  expect((await made.entries()).map(({ id }) => id)).toEqual(['L-1', 'L-2'])
  // Its conversation costs nothing to wake here, and two would mend one part all the same.
  await letRest(made, { tokenCount: 60_000 })
  expect(await sendTo(made, 'S1-BUILD', further)).toContain(restedWriterTexts.takenUp('S1-BUILD', 'S1-FIX'))
  await made.call('override', { reason: 'Only S1-BUILD knows why.' })
  expect(await sendTo(made, 'S1-BUILD', further)).toBeNull()
})

test('nobody is ordered to mend a part that was taken back, which is built anew', async () => {
  const made = await foundOnce()
  await made.readAgain('R1', made.git(made.treeOf('S1-BUILD'), 'rev-parse', 'HEAD'), ['L-1'])
  for (const operation of ['land', 'undo']) {
    await made.pass()
    expect([operation, (await made.call(operation, operation === 'land' ? { agent: 'S1-BUILD' } : {})).exitCode]).toEqual([operation, 0])
  }
  await made.find('L-2', 'R1')
  await made.pass()
  await letRest(made)
  expect(await sendTo(made, 'S1-BUILD', 'Mend L-2, and the part goes in again.')).toContain(restedWriterTexts.nothingLeft('S1-BUILD', 'S1'))
  expect(ordersIn(made)).toEqual([])
  expect(await made.call('brief', { item: 'S1', job: 'build' })).toMatchObject({ exitCode: 0 })
})

test('the rounds of a part go on under the new writer, which gets the next repair too, and its landing takes in the work of the one before', async () => {
  const made = await foundOnce()
  await letRest(made)
  await sendTo(made, 'S1-BUILD', mendIt)
  // It mends the part and reports.
  const tree = goOut(made)
  const mends = async (round: number): Promise<string> => {
    await made.pass()
    const commit = made.commit(tree, 'src/S1.ts', `mended ${String(round)}\n`)
    const old = JSON.parse(made.files.get(`${shop}/reports/S1-BUILD.1.json`) ?? '{}') as object
    made.write(`reports/S1-FIX.${String(round)}.json`, { ...old, name: 'S1-FIX', round, at: made.now() })
    made.log('judged', { agent: 'S1-FIX', round, verdict: 'accepted', reason: null })
    return commit
  }
  const first = await mends(1)
  const { text } = await made.call('review', { stage: 'slice', fix: 'S1-FIX' })
  expect(text).toContain('L-1')
  await made.readAgain('R1', first, ['L-1'], 'open')
  await made.pass()
  made.give('L-1', { item: 'S1' })

  // It is cheap to wake, so it gets the next repair by the message.
  await letRest(made)
  expect(await sendTo(made, 'S1-FIX', mendIt)).toBeNull()
  expect(ordersIn(made)).toHaveLength(1)
  made.write('agents/S1-FIX.json', { ...(JSON.parse(made.files.get(`${shop}/agents/S1-FIX.json`) ?? '{}') as object), state: 'reported' })
  const second = await mends(2)
  await made.readAgain('R1', second, ['L-1'], 'open')
  await made.pass()
  made.give('L-1', { item: 'S1' })
  // Two rounds are the most without a word of the person's, whoever of the two mended.
  await letRest(made)
  expect(await sendTo(made, 'S1-FIX', mendIt)).toContain('S1 has had its last round of fixes')

  await made.readAgain('R1', second, ['L-1'])
  expect(await made.call('land', { agent: 'S1-FIX' })).toMatchObject({ exitCode: 0 })
  expect(JSON.parse(made.files.get(`${shop}/plan.json`) ?? '{}')).toMatchObject({ items: [{ id: 'S1', landed: made.git('/shop', 'rev-parse', 'shop-1') }, {}] })
  expect(made.files.get('/shop/src/S1.ts')).toBe('mended 2\n')
  for (const gone of [tree, made.treeOf('S1-BUILD')]) expect([gone, made.files.has(`${gone}/.git`)]).toEqual([gone, false])
})
