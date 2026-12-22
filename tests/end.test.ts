// The end of an agent of orchestra's: what the coordinator receives, the send-back, the unstructured report, the end by
// error and the dispatch that waits for a free place. The payloads are those recorded with Claude Code 2.1.352
// (checks/payloads/windows/agent.report.*.json), with the agent's id and type made orchestra's.
import type { AgentReportInput, AgentReportResult, EngineInterface, SessionSendArgs } from 'claude-code'
import { expect, mock, test } from 'claude-code/testing'
import { reportFile, reportPage } from '../mod/core/paths.ts'
import { answerReport } from '../mod/events/end.ts'
import { noteStarted, runs } from '../mod/io/agents.ts'
import { noteEnd } from '../mod/io/holder.ts'
import { stopWords } from '../mod/ops/registry.ts'
import type { StopWords } from '../mod/ops/stop.ts'
import { endSteps, endTexts } from '../mod/text/report.ts'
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
  push = () => Promise.resolve({ result: { pushSent: false }, text: 'Not sent: Remote Control inactive.' }),
}: {
  readonly change?: object
  readonly files?: Readonly<Record<string, string>>
  readonly delivered?: { isDelivered: true } | { isDelivered: false; reason: string }
  /** What Claude Code lists of its agents. */
  readonly listed?: readonly { id: string; status: string }[]
  /** What `$.tool.call` answers. */
  readonly push?: () => Promise<unknown>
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
  const called: unknown[] = []
  const $ = {
    ...engine.$,
    tool: {
      ...engine.$.tool,
      call: (args: unknown) => {
        called.push(args)
        return push()
      },
    },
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
  return { ...engine, $, sent, submitted, called }
}

/** Ends the agent through the handler. `beneath` counts the calls of the rest of the chain. */
async function end($: EngineInterface, e: AgentReportInput, words: StopWords = stopWords()) {
  const beneath: AgentReportInput[] = []
  const goOn = (input: AgentReportInput): Promise<AgentReportResult> => {
    beneath.push(input)
    return Promise.resolve({ text: input.text, review: 'off' })
  }
  const run = { signal: new AbortController().signal, budget: { remainingMs: 40_000 }, know: () => undefined, goOn }
  return { result: await answerReport($, e, run, words), beneath }
}

const recordOf = (files: ReadonlyMap<string, string>): Record<string, unknown> =>
  JSON.parse(files.get(record) ?? '{}') as Record<string, unknown>

const linesOf = (files: ReadonlyMap<string, string>, path: string): Record<string, unknown>[] =>
  (files.get(path) ?? '')
    .split('\n')
    .filter((line) => line !== '')
    .map((line) => JSON.parse(line) as Record<string, unknown>)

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
  // The log's line comes with the start the send-back causes, which Claude Code may refuse.
  expect(linesOf(folder.files, log)).toEqual([])
})

test('where the record cannot say that the agent was sent back, nothing is sent, and its last text is filed', async () => {
  const folder = folderOf()
  folder.holdFile(record, 'EPERM', Infinity)
  const first = await end(folder.$, endOf('completed'))
  const second = await end(folder.$, endOf('completed'))
  expect(folder.sent).toEqual([])
  for (const { result } of [first, second]) {
    expect(result).toEqual({ text: endTexts.unstructured('S1-BUILD', page) })
    expect(result.text).not.toContain(marker)
  }
  expect(folder.files.get(stored)).toContain(marker)
})

test('where Claude Code does not take the send-back, its last text is filed', async () => {
  const folder = folderOf({ delivered: { isDelivered: false, reason: 'the agent is gone' } })
  const { result } = await end(folder.$, endOf('completed'))
  expect(result).toEqual({ text: endTexts.unstructured('S1-BUILD', page) })
  expect(result.text).not.toContain(marker)
  expect(folder.files.get(stored)).toContain(marker)
  expect(folder.sent).toHaveLength(1)
  expect(recordOf(folder.files)).toMatchObject({ state: 'ended', report: page, isSentBack: false })
})

test("an end by error after a filed report gives that report's account, and its record keeps the page", async () => {
  const folder = folderOf({ files: { [stored]: JSON.stringify(report) } })
  const { result } = await end(folder.$, endOf('failed'))
  const account = endTexts.reported('S1-BUILD', {
    status: 'done-with-concerns',
    summary: report.summary,
    counts: { important: 1, minor: 0, optional: 2 },
    hasQuestions: true,
    page,
  })
  expect(result).toEqual({ text: account })
  expect(recordOf(folder.files)).toMatchObject({ state: 'failed', report: page })
})

test('a key in the last text of an agent is filed in neither its unstructured report nor its page', async () => {
  const key = ['ghp', 'Zq7Rw2Lx9Tb4'.repeat(3)].join('_')
  const folder = folderOf({ change: { isSentBack: true } })
  await end(folder.$, { ...endOf('completed'), text: `curl -H "token ${key}" exited 0` })
  expect(folder.files.get(stored)).toBeDefined()
  for (const path of [stored, page]) expect(folder.files.get(path), path).not.toContain(key)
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
  expect(result).toEqual({ text: `${endTexts.failed('S1-BUILD')} ${endTexts.continues}` })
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
    expect(result).toEqual({ text: `${endTexts.failed('S1-BUILD')} ${endTexts.continues}` })
    expect(result.text).not.toContain(marker)
    expect(folder.sent).toEqual([])
  }
  // The record that could not be written is one fault.
  expect(faultsIn(broken)).toHaveLength(1)
})

test('an agent that was stopped is sent nothing', async () => {
  const folder = folderOf()
  const { result } = await end(folder.$, endOf('stopped'))
  expect(result).toEqual({ text: `${endTexts.stopped('S1-BUILD')} ${endTexts.continues}` })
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
  expect(broken.result).toEqual({ text: `${endTexts.failed('S1-BUILD')} ${endTexts.continues}` })
  expect(faultsIn(unread)).toHaveLength(1)
})

/** The work `shop` after a clear: the folder's file names `holder`, and S1-BUILD was sent out before the clear. */
function cleared(holder: string, stoppedAt: string | null = null) {
  const folder = folderOf({ files: worked(holder, { stoppedAt }).files, listed: running(agentId) })
  const index = JSON.parse(folder.files.get(`${data}/started/${agentId}.json`) ?? '{}') as Record<string, unknown>
  folder.files.set(`${data}/started/${agentId}.json`, JSON.stringify({ ...index, conversation: 'before-the-clear' }))
  return folder
}

test('an agent that the conversation before a clear sent out is sent nothing, and its last text and its line are filed, while the stop stands too', async () => {
  noteEnd('before-the-clear', 'clear')
  try {
    for (const stoppedAt of [null, '2026-01-02T03:10:00+00:00']) {
      const folder = cleared('before-the-clear', stoppedAt)
      const { result } = await end(folder.$, endOf('completed'))
      expect(folder.sent).toEqual([])
      const tail = stoppedAt === null ? '' : `\n${endTexts.stillWork([])}`
      expect(result).toEqual({ text: `${endTexts.unstructured('S1-BUILD', page)}${tail}` })
      expect(folder.files.get(stored)).toContain(marker)
      const lines = linesOf(folder.files, log).map(({ kind, conversation }) => [kind, conversation])
      expect(lines).toEqual([['ended', 'before-the-clear']])
    }
    // Where another conversation has taken the folder since, nothing is filed or logged, and the end says why.
    const taken = cleared('other')
    const { result } = await end(taken.$, endOf('completed'))
    expect(result).toEqual({ text: `${endTexts.notSentBack('S1-BUILD')}\n${endTexts.elsewhere}` })
    expect([taken.files.get(stored), taken.files.get(log), faultsIn(taken)]).toEqual([undefined, undefined, []])
    // One that this conversation sent out after the clear is sent back as in any other.
    const later = folderOf()
    expect((await end(later.$, endOf('completed'))).result).toEqual({ consumed: endTexts.sentBack('S1-BUILD') })
    expect(later.sent).toEqual([{ to: { agentId }, text: endTexts.callReport }])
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

test("through the mod, while the person's stop stands an agent that ends without a report is sent nothing, and its last text is filed", async ($, on) => {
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
  expect(reported.text).toStartWith('S1-BUILD has ended with no report filed, so its last text is filed as it stands')
  expect(reported.text).not.toContain(marker)
  expect(engine.files.get(stored)).toContain(marker)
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

test('under a switch an agent that reported and waits for its own work counts as at work, and nobody is notified', async () => {
  // S2-BUILD filed its report and ended its turn while its command runs on, which Claude Code lists as waiting.
  const others = { b2: ['S2-BUILD', 'reported'] } as const
  const listed = [...running(agentId), { id: 'b2', status: 'waiting' }]
  const folder = folderOf({ files: { ...stoppedFiles(true, others), ...withReport }, listed })
  const { result } = await end(folder.$, endOf('completed'))
  expect(result.text).toEndWith(`\n${endTexts.stillWork(['S2-BUILD'])}`)
  expect(result.text).not.toContain(endTexts.lastEnded(stopTexts.steps))
  expect(folder.called).toEqual([])
})

test('after a switch the last end tells the coordinator what to do and what to tell the person, whoever ended it', async () => {
  const cases = [
    ['stopped', {}, endTexts.stopped('S1-BUILD')],
    ['failed', {}, endTexts.failed('S1-BUILD')],
    ['completed', withReport, null],
  ] as const
  for (const [status, files, first] of cases) {
    // The damaged file of one that ended before keeps nobody from being told.
    const folder = folderOf({
      files: { ...stoppedFiles(true), ...files, [`${data}/started/b9.json`]: '{' },
      listed: [...running(agentId), { id: 'b9', status: 'completed' }],
    })
    const { result } = await end(folder.$, endOf(status))
    expect(result.text).toEndWith(`\n${endTexts.lastEnded(stopTexts.steps)}`)
    if (first !== null) expect(result.text).toBe(`${first}\n${endTexts.lastEnded(stopTexts.steps)}`)
    expect(result.text).not.toContain(marker)
    // The program notifies the person itself, once, with the sentence and the steps.
    expect(folder.called).toEqual([notified])
  }
  // The text holds the program's words alone, with the steps of the registry's entry, and asks for the reply alone.
  expect(endTexts.lastEnded(stopTexts.steps)).toContain(stopTexts.steps)
  expect(endTexts.lastEnded(stopTexts.steps)).not.toContain('PushNotification')
})

/** The call of Claude Code's `PushNotification` at the last end after a switch: the sentence alone, as a phone shows it. */
const notified = { tool: 'PushNotification', message: endTexts.canChangeNow, status: 'proactive' }

test('only the last end after a switch notifies the person, and a notification refused or broken changes nothing of its text', async () => {
  // Not at an end while another agent works, under a plain stop, or with no stop.
  const others = { b2: ['S2-BUILD', 'running'] } as const
  const notLast = [
    folderOf({ files: { ...stoppedFiles(true, others), ...withReport }, listed: running(agentId, 'b2') }),
    folderOf({ files: { ...stoppedFiles(false), ...withReport }, listed: running(agentId) }),
    folderOf({ files: withReport, listed: running(agentId) }),
  ]
  for (const folder of notLast) {
    await end(folder.$, endOf('completed'))
    expect(folder.called).toEqual([])
  }
  const answers = [
    () => Promise.reject(new Error('PushNotification failed')),
    () => Promise.resolve({ deny: 'The person refused the tool.' }),
    () => Promise.resolve({ result: { pushSent: false }, text: 'Not sent: this terminal is active.' }),
  ]
  for (const push of answers) {
    const folder = folderOf({ files: stoppedFiles(true), listed: running(agentId), push })
    const { result } = await end(folder.$, endOf('failed'))
    expect(result.text).toBe(`${endTexts.failed('S1-BUILD')}\n${endTexts.lastEnded(stopTexts.steps)}`)
    expect([folder.called, faultsIn(folder)]).toEqual([[notified], []])
  }
})

test('after a switch an agent that ends without a report is sent back once, and the last end is told after its second end', async () => {
  const folder = folderOf({ files: stoppedFiles(true), listed: running(agentId) })
  const first = await end(folder.$, endOf('completed'))
  expect(first.result).toEqual({ consumed: endTexts.sentBack('S1-BUILD') })
  expect([folder.sent, folder.called]).toEqual([[{ to: { agentId }, text: endTexts.callReport }], []])
  // It ends again without its report: its last text is filed, and this end is the last.
  const second = await end(folder.$, endOf('completed'))
  expect(second.result.text).toBe(`${endTexts.unstructured('S1-BUILD', page)}\n${endTexts.lastEnded(stopTexts.steps)}`)
  expect([folder.sent, folder.called]).toEqual([[{ to: { agentId }, text: endTexts.callReport }], [notified]])
  expect(recordOf(folder.files)).toMatchObject({ state: 'ended', report: page })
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
  const { result } = await end(folder.$, endOf('completed'), words)
  expect(result.text).toEndWith('\n1. Ring the bell.')
  expect(result.text).not.toContain(stopTexts.steps)
})

test('where work.json cannot be read as the stop is asked, its last text is filed, its record reads ended, and its text names the file', async () => {
  const folder = folderOf({ files: { [`${shop}/work.json`]: '{' }, listed: running(agentId) })
  const { result } = await end(folder.$, endOf('completed'))
  const [first, ...rest] = (result.text ?? '').split('\n')
  expect(first).toBe(endTexts.unstructured('S1-BUILD', page).split('\n')[0])
  expect(rest).toEqual([`The report's page stands at ${page}.`, expect.stringContaining('work.json')])
  expect(folder.sent).toEqual([])
  expect(folder.files.get(stored)).toContain(marker)
  expect(recordOf(folder.files)).toMatchObject({ state: 'ended', report: page })
  const steps = faultsIn(folder).map(
    (path) => (JSON.parse(folder.files.get(path) ?? '{}') as { report: { where: { step: string } } }).report.where.step,
  )
  // The log's line needs the same file, and is the one fault.
  expect(steps).toEqual([endSteps.writeLog])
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

test('where another conversation took the folder, an end says so, and names no waiting dispatch and nothing of a stop', async () => {
  const folder = folderOf({
    files: { ...stoppedFiles(true), ...takenFiles, [ledger]: `${waitingEntry('L-1', 'S2-BUILD')}\n` },
    listed: running(agentId),
  })
  const stopped = await end(folder.$, endOf('stopped'))
  expect(stopped.result).toEqual({ text: `${endTexts.stopped('S1-BUILD')}\n${endTexts.elsewhere}` })
  const failed = await end(folder.$, endOf('failed'))
  expect(failed.result).toEqual({ text: `${endTexts.failed('S1-BUILD')}\n${endTexts.elsewhere}` })
  expect([folder.submitted, folder.called]).toEqual([[], []])
})

// Every way an end goes, against every state of the folder: one text each, and each true

const takenFiles = { [held]: JSON.stringify({ conversation: 'other', title: 'shop-2', work: 'shop' }) }

/** The states of the folder, by the files that make each. */
const folders = {
  free: {},
  plain: stoppedFiles(false),
  switch: stoppedFiles(true),
  unreadable: { [`${shop}/work.json`]: '{' },
  taken: takenFiles,
} as const

/** How the agent ends: its status, the change of its record and the files beside, and its own text where it has one. */
const ways = {
  reported: { status: 'completed', change: {}, files: withReport },
  failed: { status: 'failed', change: {}, files: {} },
  stopped: { status: 'stopped', change: {}, files: {} },
  second: { status: 'completed', change: { isSentBack: true }, files: {} },
  first: { status: 'completed', change: {}, files: {} },
} as const

/** The end's own text in a folder whose work is not known to be taken, or the reason of `{ consumed }`. */
function ownText(way: keyof typeof ways, stands: boolean | null): string {
  const name = 'S1-BUILD'
  const counts = { important: 1, minor: 0, optional: 2 }
  const continued = (text: string) => (stands === false ? `${text} ${endTexts.continues}` : text)
  return {
    reported: endTexts.reported(name, {
      status: 'done-with-concerns',
      summary: report.summary,
      counts,
      hasQuestions: true,
      page,
    }),
    failed: continued(endTexts.failed(name)),
    stopped: continued(endTexts.stopped(name)),
    second: endTexts.unstructured(name, page),
    // Where a plain stop stands or cannot be read, nothing is sent, and its last text is filed.
    first: stands === false ? endTexts.sentBack(name) : endTexts.unstructured(name, page),
  }[way]
}

/** What the coordinator receives, where it is known whole. */
function expected(way: keyof typeof ways, state: keyof typeof folders): AgentReportResult | null {
  const elsewhere = way === 'second' || way === 'first' ? endTexts.notSentBack('S1-BUILD') : ownText(way, true)
  switch (state) {
    case 'free':
      return way === 'first' ? { consumed: ownText(way, false) } : { text: ownText(way, false) }
    case 'plain':
      return { text: way === 'stopped' ? ownText(way, true) : `${ownText(way, true)}\n${endTexts.stillWork([])}` }
    case 'switch':
      // Under a switch, each agent files its report, so one that ended without it is sent back.
      if (way === 'first') return { consumed: ownText(way, false) }
      return { text: `${ownText(way, true)}\n${endTexts.lastEnded(stopTexts.steps)}` }
    case 'unreadable':
      return null
    case 'taken':
      return { text: `${elsewhere}\n${endTexts.elsewhere}` }
  }
}

test("each way of ending in each state of the folder gives one true text, the program's own", async () => {
  for (const [way, { status, change, files }] of Object.entries(ways) as [
    keyof typeof ways,
    (typeof ways)[keyof typeof ways],
  ][]) {
    for (const state of Object.keys(folders) as (keyof typeof folders)[]) {
      const cell = `${way} where ${state}`
      const folder = folderOf({ change, files: { ...folders[state], ...files }, listed: running(agentId) })
      const { result } = await end(folder.$, endOf(status))
      const whole = expected(way, state)
      if (whole === null) {
        // Nobody knows whether a stop stands, so none is claimed, and the file is named.
        const [first = '', ...rest] = (result.text ?? '').split('\n').reverse()
        expect(result.text, cell).toStartWith(`${ownText(way, null)}\n`)
        expect([first, rest.length > 0], cell).toEqual([expect.stringContaining('work.json'), true])
      } else {
        expect(result, cell).toEqual(whole)
      }
      const text = result.text ?? result.consumed
      expect(text, cell).not.toContain(marker)
      // Where a message is held or refused, no text says that one continues the agent, and none says a stop twice.
      if (state !== 'free') expect(text, cell).not.toContain(endTexts.continues)
      expect(text.split('stop stands').length, cell).toBeLessThan(3)
      // Another conversation's folder is no fault, and only the last end after a switch notifies.
      if (state === 'taken') expect(faultsIn(folder), cell).toEqual([])
      expect(folder.called, cell).toEqual(state === 'switch' && way !== 'first' ? [notified] : [])
    }
  }
})

test('an end whose record could not be written no longer counts as running once Claude Code no longer lists the agent', async () => {
  const folder = folderOf({ files: takenFiles })
  await noteStarted(folder.$, agentId)
  const helper = { name: 'S1-BUILD', session: 'shop-1', state: 'running', report: null, agentId } as const
  expect(await runs(folder.$, helper)).toBe(true)
  await end(folder.$, endOf('failed'))
  // The write was barred, so the record still reads running.
  expect(recordOf(folder.files)).toMatchObject({ state: 'running' })
  expect(await runs(folder.$, helper)).toBe(false)
})
