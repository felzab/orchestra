// The end of an agent of orchestra's: what the coordinator receives, the send-back, the unstructured report, the end by
// error and the dispatch that waits for a free place. The payloads are those recorded with Claude Code 2.1.352
// (checks/payloads/windows/agent.report.*.json), with the agent's id and type made orchestra's.
import type { AgentReportInput, AgentReportResult, EngineInterface, SessionSendArgs } from 'claude-code'
import { expect, mock, test } from 'claude-code/testing'
import { reportFile, reportPage } from '../mod/core/paths.ts'
import type { DispatchHold } from '../mod/core/types.ts'
import { answerReport } from '../mod/events/end.ts'
import { noteEnd } from '../mod/io/holder.ts'
import { makeRegistry, stopWords } from '../mod/ops/registry.ts'
import type { StopWords } from '../mod/ops/stop.ts'
import { endTexts } from '../mod/text/report.ts'
import { stopTexts } from '../mod/text/stop.ts'
import { answerFrom, data, faultsIn, held, makeCaller, me, worked } from './caller.ts'

const shop = `${data}/shop`
const agentId = 'a0000000000000001'
const record = `${shop}/agents/S1-BUILD.json`
const ledger = `${shop}/ledger/0001.jsonl`
const log = `${shop}/log/0001.jsonl`
const marker = 'PERIWINKLE'
const heardAt = '2026-01-02T03:00:00+00:00'
const page = reportPage(shop, 'S1-BUILD', 1)
const stored = reportFile(shop, 'S1-BUILD', 1)
const provider = { plugin: 'orchestra@inline', tier: 'user' } as const

/** The recorded end of each status, of the agent S1-BUILD, its text holding the marker. */
const endOf = (status: AgentReportInput['status']): AgentReportInput => ({
  agentId,
  subagentType: 'orchestra:writer',
  status,
  provider,
  text: `${marker}: finished`,
})

/** The plan's S1 names REQ-3 and REQ-4. */
const plan = {
  format: 1,
  sessions: [],
  requirements: ['REQ-3', 'REQ-4'].map((id) => ({ id, statement: 'It holds.', source: 'ruling 1', proof: 'a test' })),
  items: [{ id: 'S1', title: 'The cart', paths: ['src/cart.ts'], requirements: ['REQ-3', 'REQ-4'], premises: [] }],
}

/** A writer's report of round 1, as the tool stores it, with one finding of each class and one question. */
const report = {
  name: 'S1-BUILD',
  round: 1,
  at: '2026-01-02T03:04:05+00:00',
  status: 'done-with-concerns',
  summary: 'The cart keeps its items across a reload.',
  done: [],
  requirements: [],
  findings: (['important', 'optional', 'optional'] as const).map((weight) => ({
    title: 'A guest loses the cart',
    class: weight,
    silent: true,
    origin: 'earlier',
    place: { path: 'src/cart.ts', symbol: 'restore' },
    harm: 'The items go.',
    likelihood: 'Each guest.',
    checklist: null,
    repair: 'Keep it.',
    proof: 'pnpm test cart',
  })),
  questions: ['May a guest keep a cart?'],
  notVerified: [],
  wrongInBrief: [],
  besides: [],
  notTested: [],
  riskiestLine: 'src/cart.ts :: restore',
}

/**
 * The work `shop`, held by this conversation, in which S1-BUILD of `agentId` runs in round 1, with the record's fields
 * and the files given. `delivered` is what `$.session.send` answers.
 */
function folderOf({
  change = {},
  files = {},
  delivered = { isDelivered: true },
  listed = [],
}: {
  readonly change?: object
  readonly files?: Readonly<Record<string, string>>
  readonly delivered?: { isDelivered: true } | { isDelivered: false; reason: string }
  /** What Claude Code lists of its agents. */
  readonly listed?: readonly { id: string; status: string }[]
} = {}) {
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
      [record]: JSON.stringify({ ...helper, ...change }),
      ...files,
    },
  })
  engine.state.set(`lastEventAt#${agentId}`, heardAt)
  const sent: SessionSendArgs[] = []
  const submitted: string[] = []
  const $ = {
    ...engine.$,
    session: {
      ...engine.$.session,
      redact: (text: string) => Promise.resolve(text),
      send: (args: SessionSendArgs) => {
        sent.push(args)
        return Promise.resolve(delivered)
      },
    },
    prompt: {
      submit: ({ text }: { text: string }) => {
        submitted.push(text)
        return Promise.resolve({ text })
      },
    },
    agent: { list: () => Promise.resolve(listed) },
  } as unknown as EngineInterface
  return { ...engine, $, sent, submitted }
}

/** Ends the agent through the handler, with the holds given. `beneath` counts the calls of the rest of the chain. */
async function end(
  $: EngineInterface,
  e: AgentReportInput,
  holds: readonly DispatchHold[] = [],
  words: StopWords = stopWords(),
) {
  const beneath: AgentReportInput[] = []
  const goOn = (input: AgentReportInput): Promise<AgentReportResult> => {
    beneath.push(input)
    return Promise.resolve({ text: input.text, review: 'off' })
  }
  const run = { signal: new AbortController().signal, budget: { remainingMs: 40_000 }, know: () => undefined, goOn }
  return { result: await answerReport($, e, run, holds, words), beneath }
}

const recordOf = (files: ReadonlyMap<string, string>): Record<string, unknown> =>
  JSON.parse(files.get(record) ?? '{}') as Record<string, unknown>

const linesOf = (files: ReadonlyMap<string, string>, path: string): Record<string, unknown>[] =>
  (files.get(path) ?? '')
    .split('\n')
    .filter((line) => line !== '')
    .map((line) => JSON.parse(line) as Record<string, unknown>)

/** A planted entry that holds every agent back, as the person's stop does. */
const stopping: DispatchHold = {
  name: 'planted',
  ask: () => Promise.resolve({ trigger: 'go-on', sentence: 'The person has stopped the work.' }),
}

test("an end with a stored report gives the coordinator the program's account of it, and none of the agent's text", async () => {
  // Sent back once in this round, and it filed its report then.
  const folder = folderOf({ change: { isSentBack: true }, files: { [stored]: JSON.stringify(report) } })
  const { result, beneath } = await end(folder.$, endOf('completed'))
  expect(beneath).toHaveLength(1)
  expect(result).toEqual({
    text: endTexts.reported('S1-BUILD', {
      status: 'done-with-concerns',
      summary: report.summary,
      counts: { important: 1, minor: 0, optional: 2 },
      hasQuestions: true,
      page,
    }),
  })
  for (const part of ['S1-BUILD', 'done with concerns', report.summary, '1 important, 0 minor, 2 optional', page]) {
    expect(result.text).toContain(part)
  }
  expect(result.text).toContain('It asks questions')
  expect(result.text).not.toContain(marker)
  // The record is written once, with the state, the page and the time the agent was last heard of, and the round's
  // send-back is over, so that a later round's end without a report is sent back anew.
  const written = { state: 'reported', report: page, lastEventAt: heardAt, isSentBack: false }
  expect(recordOf(folder.files)).toMatchObject(written)
  expect(linesOf(folder.files, log).map(({ kind }) => kind)).toEqual(['reported'])
  expect(folder.sent).toEqual([])
})

test('an agent that ends without a report is sent back once to call report, and its end is consumed', async () => {
  const folder = folderOf()
  const { result } = await end(folder.$, endOf('completed'))
  expect(result).toEqual({ consumed: endTexts.sentBack('S1-BUILD') })
  expect(result.consumed).toBe(
    'S1-BUILD is still at work: it was sent back to file its report, which follows as a notice.',
  )
  expect(folder.sent).toEqual([{ to: { agentId }, text: endTexts.callReport }])
  // The send-back is part of the same round.
  expect(recordOf(folder.files)).toMatchObject({ state: 'running', isSentBack: true, report: null, rounds: 1 })
  expect(linesOf(folder.files, log).map(({ kind }) => kind)).toEqual(['sentBack'])
})

test('where the record cannot say that the agent was sent back, nothing is sent, and the end reaches the coordinator', async () => {
  const folder = folderOf()
  folder.holdFile(record, 'EPERM', Infinity)
  const first = await end(folder.$, endOf('completed'))
  const second = await end(folder.$, endOf('completed'))
  expect(folder.sent).toEqual([])
  for (const { result } of [first, second]) {
    expect(result).toEqual({ text: endTexts.unmarked('S1-BUILD') })
    expect(result.text).not.toContain(marker)
  }
})

test('where Claude Code does not take the send-back, the end is passed on as one without a report', async () => {
  const folder = folderOf({ delivered: { isDelivered: false, reason: 'the agent is gone' } })
  const { result } = await end(folder.$, endOf('completed'))
  expect(result).toEqual({ text: endTexts.unsent('S1-BUILD', 'the agent is gone') })
  expect(result.text).not.toContain(marker)
  expect(folder.sent).toHaveLength(1)
  expect(recordOf(folder.files)).toMatchObject({ state: 'ended', isSentBack: false })
})

test('with a planted hold, an agent that ends without a report is sent nothing and its end is passed on', async () => {
  const folder = folderOf()
  const { result } = await end(folder.$, endOf('completed'), [stopping])
  expect(result).toEqual({ text: endTexts.heldEnd('S1-BUILD', 'The person has stopped the work.') })
  expect(folder.sent).toEqual([])
  expect(recordOf(folder.files)).toMatchObject({ state: 'ended', report: null })
})

test('a second end without the call files its text as unstructured, naming every requirement id of the order', async () => {
  const folder = folderOf({ change: { isSentBack: true } })
  const { result } = await end(folder.$, endOf('completed'))
  expect(result).toEqual({ text: endTexts.unstructured('S1-BUILD', page) })
  expect(result.text).toContain('unstructured')
  expect(result.text).not.toContain(marker)
  expect(folder.sent).toEqual([])
  const filed = JSON.parse(folder.files.get(stored) ?? '{}') as Record<string, unknown>
  expect(filed).toMatchObject({
    name: 'S1-BUILD',
    round: 1,
    unstructured: `${marker}: finished`,
    notNamed: ['REQ-3', 'REQ-4'],
  })
  expect(folder.files.get(page)).toContain(marker)
  expect(recordOf(folder.files)).toMatchObject({ state: 'ended', report: page, isSentBack: false })
})

test('after a call of report broke in the round, the first end is filed as unstructured and nothing is sent', async () => {
  const folder = folderOf()
  folder.state.set(`reportFaulted#${agentId}`, true)
  const { result } = await end(folder.$, endOf('completed'))
  expect(result).toEqual({ text: endTexts.unstructured('S1-BUILD', page) })
  expect(folder.sent).toEqual([])
  expect(folder.files.get(stored)).toContain(marker)
  // The mark is the round's alone.
  expect(folder.state.get(`reportFaulted#${agentId}`)).toBe(false)
  // The agent called report once and ended once, and neither the page nor the coordinator's text says otherwise.
  for (const text of [folder.files.get(page) ?? '', result.text ?? '']) {
    expect(text).not.toContain('twice')
    expect(text).not.toContain('without calling report')
  }
})

test('an agent that ends with an error is stored as failed, with no word of the error anywhere', async () => {
  const folder = folderOf()
  const { result } = await end(folder.$, endOf('failed'))
  expect(result).toEqual({ text: endTexts.failed('S1-BUILD') })
  expect(folder.sent).toEqual([])
  expect(recordOf(folder.files)).toMatchObject({ state: 'failed', lastEventAt: heardAt })
  expect(linesOf(folder.files, log)).toEqual([expect.objectContaining({ kind: 'ended', state: 'failed' })])
  for (const path of [record, log]) expect(folder.files.get(path), path).not.toContain(marker)
  expect(result.text).not.toContain(marker)
})

test("an end by error whose stored report cannot be read, or whose record cannot be written, still gives the program's text", async () => {
  const unread = folderOf({ files: { [stored]: '{' } })
  const broken = folderOf()
  const write = (path: string, text: string): Promise<void> =>
    path.startsWith(`${shop}/agents/`)
      ? Promise.reject(new Error('ENOSPC: no space left on device, write'))
      : broken.$.fs.write(path, text)
  const $ = { ...broken.$, fs: { ...broken.$.fs, write } } as unknown as EngineInterface
  for (const [folder, engine] of [
    [unread, unread.$],
    [broken, $],
  ] as const) {
    const { result } = await end(engine, endOf('failed'))
    expect(result).toEqual({ text: endTexts.failed('S1-BUILD') })
    expect(result.text).not.toContain(marker)
    expect(folder.sent).toEqual([])
  }
  // The record that could not be written is one fault.
  expect(faultsIn(broken)).toHaveLength(1)
})

test('an agent that was stopped is sent nothing', async () => {
  const folder = folderOf()
  const { result } = await end(folder.$, endOf('stopped'))
  expect(result).toEqual({ text: endTexts.stopped('S1-BUILD') })
  expect(folder.sent).toEqual([])
  expect(recordOf(folder.files)).toMatchObject({ state: 'stopped' })
})

test("another agent's end goes on as it came", async () => {
  const folder = folderOf()
  const { result } = await end(folder.$, { ...endOf('completed'), agentId: 'a0000000000000009' })
  expect(result).toEqual({ text: `${marker}: finished`, review: 'off' })
  expect(folder.sent).toEqual([])
})

/** A dispatch that waits in the ledger for a free place. */
const waitingEntry = (id: string, agent: string, trigger = 'slot') =>
  JSON.stringify({
    id,
    at: '2026-01-02T03:04:05+00:00',
    event: 'open',
    kind: 'dispatch',
    text: `Dispatch ${agent}: make the Agent call that brief gave for it again.`,
    holder: 'coordinator',
    agent,
    trigger,
  })

const lastLine = (text = ''): string => text.split('\n').at(-1) ?? ''

test('with one dispatch waiting, an agent that ends without a report is sent back, and the end after its report names it', async () => {
  const folder = folderOf({ files: { [ledger]: `${waitingEntry('L-1', 'S2-BUILD')}\n` } })
  const first = await end(folder.$, endOf('completed'))
  expect(first.result).toEqual({ consumed: endTexts.sentBack('S1-BUILD') })
  folder.files.set(stored, JSON.stringify(report))
  const second = await end(folder.$, endOf('completed'))
  expect(lastLine(second.result.text)).toBe(endTexts.slotFree([{ agent: 'S2-BUILD', id: 'L-1' }]))
  expect(folder.submitted).toEqual([])
})

test('with three waiting, each end names all three in the order they came, and the first may go out', async () => {
  const lines = [
    waitingEntry('L-1', 'S2-BUILD'),
    waitingEntry('L-2', 'S3-BUILD'),
    waitingEntry('L-3', 'S4-BUILD'),
    // One that waits for the person to go on is not named here.
    waitingEntry('L-4', 'S5-BUILD', 'go-on'),
  ]
  const folder = folderOf({ files: { [ledger]: `${lines.join('\n')}\n` } })
  const all = [
    { agent: 'S2-BUILD', id: 'L-1' },
    { agent: 'S3-BUILD', id: 'L-2' },
    { agent: 'S4-BUILD', id: 'L-3' },
  ]
  for (const status of ['stopped', 'failed', 'stopped'] as const) {
    const { result } = await end(folder.$, endOf(status))
    expect(lastLine(result.text)).toBe(endTexts.slotFree(all))
  }
  expect(folder.submitted).toEqual([])
})

test('while the stop stands an end names no waiting dispatch, and a ledger that cannot be read costs the line alone', async () => {
  const stopped = folderOf({
    files: {
      ...worked(me, { stoppedAt: '2026-01-02T03:10:00+00:00' }).files,
      [ledger]: `${waitingEntry('L-1', 'S2-BUILD')}\n`,
    },
  })
  const { result } = await end(stopped.$, endOf('failed'))
  expect(result.text).not.toContain('S2-BUILD')
  const unread = folderOf({ files: { [ledger]: '{\n' } })
  const broken = await end(unread.$, endOf('failed'))
  expect(broken.result).toEqual({ text: endTexts.failed('S1-BUILD') })
  expect(faultsIn(unread)).toHaveLength(1)
})

test('an agent that the conversation before a clear sent out is sent nothing, and its last text is filed', async () => {
  const folder = folderOf()
  const index = JSON.parse(folder.files.get(`${data}/started/${agentId}.json`) ?? '{}') as Record<string, unknown>
  folder.files.set(`${data}/started/${agentId}.json`, JSON.stringify({ ...index, conversation: 'before-the-clear' }))
  noteEnd('before-the-clear', 'clear')
  try {
    const { result } = await end(folder.$, endOf('completed'))
    expect(folder.sent).toEqual([])
    expect(result).toEqual({ text: endTexts.unstructured('S1-BUILD', page) })
    expect(folder.files.get(stored)).toContain(marker)
    // The hold is asked first.
    const held = folderOf()
    held.files.set(`${data}/started/${agentId}.json`, JSON.stringify({ ...index, conversation: 'before-the-clear' }))
    const holding = await end(held.$, endOf('completed'), [stopping])
    expect(holding.result.text).toStartWith(endTexts.heldEnd('S1-BUILD', 'The person has stopped the work.'))
    expect(held.files.get(stored)).toBeUndefined()
  } finally {
    noteEnd('before-the-clear', 'other')
  }
})

test('where the handler throws, the end reaches the coordinator as Claude Code made it, with one fault', async ($, on) => {
  const engine = makeCaller({ files: { ...worked(me).files, [`${data}/started/${agentId}.json`]: '{"agentId":' } })
  answerFrom(engine, on, me)
  mock.env(on, { HOME: '/home/ada' })
  mock.clock(on, { now: Date.UTC(2026, 0, 2, 3, 4, 5) })
  on('agent.report', (_$, e) => ({ text: e.text }))
  const reported = await $.agent.report(endOf('completed'))
  expect(reported.text).toBe(`${marker}: finished`)
  expect(faultsIn(engine)).toHaveLength(1)
})

test("through the mod, while the person's stop stands an agent that ends without a report is sent nothing", async ($, on) => {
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
  const stopped = worked(me, { stoppedAt: '2026-01-02T03:04:05+00:00' })
  const engine = makeCaller({
    files: {
      ...stopped.files,
      [`${data}/started/${agentId}.json`]: JSON.stringify(index),
      [record]: JSON.stringify(helper),
    },
  })
  answerFrom(engine, on, me)
  mock.env(on, { HOME: '/home/ada' })
  mock.clock(on, { now: Date.UTC(2026, 0, 2, 3, 4, 5) })
  on('agent.list', () => ({ value: [] }))
  on('agent.report', (_$, e) => ({ text: e.text }))
  const sent: unknown[] = []
  on('session.send', (_$, e) => {
    sent.push(e)
    return { isDelivered: true as const }
  })
  const reported = await $.agent.report(endOf('completed'))
  expect(sent).toEqual([])
  expect(reported.consumed).toBeUndefined()
  expect(reported.text).toStartWith('S1-BUILD has ended without filing its report, and it was not sent back')
  expect(reported.text).not.toContain(marker)
})

// While the person's stop stands

const stoppedAt = '2026-01-02T03:10:00+00:00'

/**
 * The files of the work `shop` with its stop set at `stoppedAt`, a switch or a plain one, and the index and the record of
 * each further agent named, by its id and state.
 */
function stoppedFiles(
  isSwitching: boolean,
  others: Readonly<Record<string, readonly [string, string]>> = {},
): Record<string, string> {
  const files: Record<string, string> = { ...worked(me, { stoppedAt, isSwitching }).files }
  for (const [id, [name, state]] of Object.entries(others)) {
    files[`${data}/started/${id}.json`] = JSON.stringify({
      agentId: id,
      workspace: '/shop',
      work: 'shop',
      name,
      type: 'orchestra:writer',
      session: 'shop-1',
      conversation: me,
      dispatchedAt: '2026-01-02T03:04:05+00:00',
    })
    files[`${shop}/agents/${name}.json`] = JSON.stringify({ name, session: 'shop-1', state, report: null, agentId: id })
  }
  return files
}

const running = (...ids: string[]) => ids.map((id) => ({ id, status: 'running' }))
const withReport = { [stored]: JSON.stringify(report) }

test('while the stop stands each end nobody stopped says how many others still work, not counting itself', async () => {
  const others = { b2: ['S2-BUILD', 'running'], b3: ['S3-BUILD', 'running'] } as const
  const folder = folderOf({
    files: { ...stoppedFiles(true, others), ...withReport },
    listed: running(agentId, 'b2', 'b3'),
  })
  const { result } = await end(folder.$, endOf('completed'))
  expect(result.text).toEndWith(`\n${endTexts.stillWork(['S2-BUILD', 'S3-BUILD'])}`)
  expect(result.text).toContain('2 other agents')
  expect(result.text).not.toContain(endTexts.lastEnded(stopTexts.steps))
  // The form for one.
  expect(endTexts.stillWork(['S2-BUILD'])).toBe(
    "The person's stop stands, and 1 other agent of orchestra's still works: S2-BUILD.",
  )
})

test('of two ends close together, where Claude Code still lists the first as running, the second is the last', async () => {
  const others = { b2: ['S2-BUILD', 'running'] } as const
  const folder = folderOf({ files: { ...stoppedFiles(true, others), ...withReport }, listed: running(agentId, 'b2') })
  const first = await end(folder.$, endOf('completed'))
  expect(first.result.text).toEndWith(`\n${endTexts.stillWork(['S2-BUILD'])}`)
  // S2-BUILD ends with an error, while S1-BUILD, whose end has written its record, is still listed as running.
  const second = await end(folder.$, { ...endOf('failed'), agentId: 'b2' })
  expect(second.result.text).toBe(`${endTexts.failed('S2-BUILD')}\n${endTexts.lastEnded(stopTexts.steps)}`)
})

test('after a switch the last end tells the coordinator what to do and what to tell the person, whoever ended it', async () => {
  const cases = [
    ['stopped', {}, endTexts.stopped('S1-BUILD')],
    ['failed', {}, endTexts.failed('S1-BUILD')],
    ['completed', withReport, null],
  ] as const
  for (const [status, files, first] of cases) {
    const folder = folderOf({ files: { ...stoppedFiles(true), ...files }, listed: running(agentId) })
    const { result } = await end(folder.$, endOf(status))
    expect(result.text).toEndWith(`\n${endTexts.lastEnded(stopTexts.steps)}`)
    if (first !== null) expect(result.text).toBe(`${first}\n${endTexts.lastEnded(stopTexts.steps)}`)
    expect(result.text).not.toContain(marker)
  }
  // The text holds the program's words alone, with the steps of the registry's entry.
  expect(endTexts.lastEnded(stopTexts.steps)).toContain('PushNotification')
  expect(endTexts.lastEnded(stopTexts.steps)).toContain(stopTexts.steps)
})

test('after a switch an agent that ends without a report as the last is sent nothing, and its end says so with the steps', async () => {
  const folder = folderOf({ files: stoppedFiles(true), listed: running(agentId) })
  const { result } = await end(folder.$, endOf('completed'), makeRegistry(folder.$).dispatchHolds)
  expect(result.text).toBe(`${endTexts.endedWhileStopped('S1-BUILD')}\n${endTexts.lastEnded(stopTexts.steps)}`)
  expect(folder.sent).toEqual([])
  expect(recordOf(folder.files)).toMatchObject({ state: 'ended', report: null })
})

test('the agent whose end this is is not counted, though its own record could not be written', async () => {
  const folder = folderOf({ files: stoppedFiles(true), listed: running(agentId) })
  const write = (path: string, text: string): Promise<void> =>
    path.startsWith(`${shop}/agents/`)
      ? Promise.reject(new Error('ENOSPC: no space left on device, write'))
      : folder.$.fs.write(path, text)
  const $ = { ...folder.$, fs: { ...folder.$.fs, write } } as unknown as EngineInterface
  const { result } = await end($, endOf('failed'))
  expect(recordOf(folder.files)).toMatchObject({ state: 'running' })
  expect(result.text).toBe(`${endTexts.failed('S1-BUILD')}\n${endTexts.lastEnded(stopTexts.steps)}`)
})

test('a word changed in the steps of the registry entry changes the text at the last end', async () => {
  const folder = folderOf({ files: { ...stoppedFiles(true), ...withReport }, listed: running(agentId) })
  const words = { ...stopWords(), steps: '1. Ring the bell.' }
  const { result } = await end(folder.$, endOf('completed'), [], words)
  expect(result.text).toEndWith('\n1. Ring the bell.')
  expect(result.text).not.toContain(stopTexts.steps)
})

test('under a plain stop no end says that the account can change', async () => {
  const plain = folderOf({ files: { ...stoppedFiles(false), ...withReport }, listed: running(agentId) })
  const unstopped = await end(plain.$, endOf('completed'))
  expect(unstopped.result.text).toEndWith(`\n${endTexts.stillWork([])}`)
  const stoppedPlain = folderOf({ files: stoppedFiles(false), listed: running(agentId) })
  expect((await end(stoppedPlain.$, endOf('stopped'))).result).toEqual({ text: endTexts.stopped('S1-BUILD') })
})

test('where a file of another agent cannot be read, the end says the count is not known and names no number', async () => {
  for (const isSwitching of [false, true]) {
    const files = { ...stoppedFiles(isSwitching), ...withReport, [`${data}/started/b2.json`]: '{' }
    const folder = folderOf({ files, listed: running(agentId, 'b2') })
    const { result } = await end(folder.$, endOf('completed'))
    // Under a switch the coordinator tells the waiting person that nobody can tell.
    const tail = isSwitching ? `${endTexts.notCounted}\n${endTexts.notCountedSwitching}` : endTexts.notCounted
    expect(result.text).toEndWith(`\n${tail}`)
    expect(result.text).toContain('started/b2.json')
    expect(result.text).not.toContain(endTexts.lastEnded(stopTexts.steps))
    expect(result.text).not.toMatch(/still works?:/)
  }
})

test('where work.json cannot be read, the end names it and claims no stop', async () => {
  const folder = folderOf({ files: { [`${shop}/work.json`]: '{' }, listed: running(agentId) })
  const planted: DispatchHold = { name: 'planted', ask: () => Promise.resolve({ trigger: 'go-on', sentence: 'Wait.' }) }
  const { result } = await end(folder.$, endOf('completed'), [planted])
  expect(result.text).toStartWith(endTexts.heldEnd('S1-BUILD', 'Wait.'))
  expect(result.text).toContain('work.json')
  expect(result.text).not.toContain("The person's stop stands")
})

test('where another conversation took the folder, an end names no waiting dispatch and adds nothing of a stop', async () => {
  const waiting = JSON.stringify({
    id: 'L-1',
    at: '2026-01-02T03:04:05+00:00',
    event: 'open',
    kind: 'dispatch',
    text: 'Dispatch S2-BUILD: make the Agent call that brief gave for it again.',
    holder: 'coordinator',
    agent: 'S2-BUILD',
    trigger: 'slot',
  })
  const taken = { [held]: JSON.stringify({ conversation: 'other', title: 'shop-2', work: 'shop' }) }
  const folder = folderOf({
    files: { ...stoppedFiles(true), ...taken, [ledger]: `${waiting}\n` },
    listed: running(agentId),
  })
  const stopped = await end(folder.$, endOf('stopped'))
  expect(stopped.result).toEqual({ text: endTexts.stoppedElsewhere('S1-BUILD') })
  expect(stopped.result.text).not.toContain('message')
  const failed = await end(folder.$, endOf('failed'))
  expect(failed.result).toEqual({ text: endTexts.failed('S1-BUILD') })
  expect(folder.submitted).toEqual([])
})
