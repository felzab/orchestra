// The end of an agent of orchestra's: what the coordinator receives, the send-back, the unstructured report, the end by
// error and the dispatch that waits for a free place. The payloads are those recorded with Claude Code 2.1.352
// (checks/payloads/windows/agent.report.*.json), with the agent's id and type made orchestra's.
import type { AgentReportInput, AgentReportResult, EngineInterface, SessionSendArgs } from 'claude-code'
import { expect, mock, test } from 'claude-code/testing'
import { reportFile, reportPage } from '../mod/core/paths.ts'
import { answerReport } from '../mod/events/end.ts'
import { noteEnd } from '../mod/io/holder.ts'
import { holdTexts } from '../mod/text/dispatch.ts'
import { endTexts } from '../mod/text/report.ts'
import { stopTexts } from '../mod/text/stop.ts'
import { answerFrom, data, faultsIn, held, makeCaller, me, worked } from './caller.ts'
import { loadLimit } from './engine.ts'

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
    place: { path: 'src/cart.ts', symbol: 'restore' },
    harm: 'The items go.',
    likelihood: 'Each guest.',
    repair: 'Keep it.',
    proof: 'pnpm test cart',
  })),
  questions: ['May a guest keep a cart?'],
  notVerified: [],
  wrongInBrief: [],
  besides: [],
  notTested: [],
  checks: [],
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
  readonly listed?: readonly { id: string; status: string; cost?: { usd: number } }[]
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
  const helper = { name: 'S1-BUILD', session: 'shop-1', state: 'running', report: null, agentId, rounds: 1 }
  const engine = makeCaller({
    files: {
      ...worked(me).files,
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
async function end($: EngineInterface, e: AgentReportInput) {
  const beneath: AgentReportInput[] = []
  const goOn = (input: AgentReportInput): Promise<AgentReportResult> => {
    beneath.push(input)
    return Promise.resolve({ text: input.text, review: 'off' })
  }
  const run = { signal: new AbortController().signal, budget: { remainingMs: 40_000 }, know: () => undefined, goOn }
  return { result: await answerReport($, e, run), beneath }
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
    }),
  })
  for (const part of ['S1-BUILD', 'done with concerns', report.summary, '1 important, 0 minor, 2 optional']) {
    expect(result.text).toContain(part)
  }
  // `judge` gives what stands there.
  expect(result.text).not.toContain(page)
  expect(result.text).toContain('It asks questions')
  expect(result.text).not.toContain(marker)
  // The record is written once, with the state, the page and the time the agent was last heard of, and the round's
  // send-back is over, so that a later round's end without a report is sent back anew.
  const written = { state: 'reported', report: page, lastEventAt: heardAt, isSentBack: false }
  expect(recordOf(folder.files)).toMatchObject(written)
  expect(linesOf(folder.files, log).map(({ kind }) => kind)).toEqual(['reported'])
  expect(folder.sent).toEqual([])
})

test('the record of an ended agent holds what it used, over a new process too, and how long its conversation is', async () => {
  const cases = [
    ['the first end', undefined, 3, 3],
    ['a later end', 3, 3.4, 3.4],
    ['the first end in a new process', 3, 0.25, 3.25],
    ['no figure', 3, undefined, 3],
  ] as const
  for (const [name, use, usd, holds] of cases) {
    const listed = [{ id: agentId, status: 'completed', ...(usd === undefined ? {} : { cost: { usd }, tokenCount: usd * 40_000 }) }]
    const folder = folderOf({ change: { use }, files: { [stored]: JSON.stringify(report) }, listed })
    await end(folder.$, endOf('completed'))
    expect([name, recordOf(folder.files)]).toMatchObject([name, { state: 'reported', use: holds }])
    expect([name, recordOf(folder.files).tokens]).toEqual([name, usd === undefined ? undefined : usd * 40_000])
  }
})

test('an agent that ends without a report is sent back once to call report, and its end is consumed', async () => {
  const folder = folderOf()
  const { result } = await end(folder.$, endOf('completed'))
  expect(result).toEqual({ consumed: endTexts.sentBack('S1-BUILD') })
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

test('a second end without the call files its text as unstructured', async () => {
  const folder = folderOf({ change: { isSentBack: true } })
  const { result } = await end(folder.$, endOf('completed'))
  expect(result).toEqual({ text: endTexts.unstructured('S1-BUILD', page) })
  expect(result.text).toContain('unstructured')
  expect(result.text).not.toContain(marker)
  expect(folder.sent).toEqual([])
  const filed = JSON.parse(folder.files.get(stored) ?? '{}') as Record<string, unknown>
  expect(filed).toMatchObject({ name: 'S1-BUILD', round: 1, unstructured: `${marker}: finished` })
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

test('an agent that ends with an error or was stopped is stored so and sent nothing, with none of its text anywhere', async () => {
  for (const state of ['failed', 'stopped'] as const) {
    const folder = folderOf()
    const { result } = await end(folder.$, endOf(state))
    expect(result).toEqual({ text: `${endTexts[state]('S1-BUILD')} ${endTexts.continues}` })
    expect(folder.sent).toEqual([])
    expect(recordOf(folder.files)).toMatchObject({ state, lastEventAt: heardAt })
    expect(linesOf(folder.files, log)).toEqual([expect.objectContaining({ kind: 'ended', state })])
    for (const path of [record, log]) expect(folder.files.get(path), path).not.toContain(marker)
  }
})

test("an end by error whose stored report cannot be read, or whose record cannot be written, still gives the program's text", async () => {
  const unread = await end(folderOf({ files: { [stored]: '{' } }).$, endOf('failed'))
  expect(unread.result).toEqual({ text: `${endTexts.failed('S1-BUILD')} ${endTexts.continues}` })
  // The record goes on reading running, and the agent whose end this is counts as none that still works.
  const folder = folderOf({ files: stoppedFiles(true), listed: running(agentId) })
  const write = (path: string, text: string): Promise<void> =>
    path.startsWith(`${shop}/agents/`)
      ? Promise.reject(new Error('ENOSPC: no space left on device, write'))
      : folder.$.fs.write(path, text)
  const $ = { ...folder.$, fs: { ...folder.$.fs, write } } as unknown as EngineInterface
  const { result } = await end($, endOf('failed'))
  expect(result).toEqual({ text: `${endTexts.failed('S1-BUILD')}\n${endTexts.lastEnded(stopTexts.steps)}` })
  expect(recordOf(folder.files)).toMatchObject({ state: 'running' })
  expect(faultsIn(folder)).toHaveLength(1)
})

/** A dispatch that waits in the ledger for a free place. */
const waitingEntry = (id: string, agent: string, trigger = 'slot') =>
  JSON.stringify({
    id,
    at: '2026-01-02T03:04:05+00:00',
    event: 'open',
    kind: 'dispatch',
    text: holdTexts.dispatch(agent),
    holder: 'coordinator',
    agent,
    trigger,
  })

const lastLine = (text = ''): string => text.split('\n').at(-1) ?? ''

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

test('while the stop stands or the week holds, an end names no waiting dispatch, and a ledger that cannot be read costs the line alone', async () => {
  const waits = { [ledger]: `${waitingEntry('L-1', 'S2-BUILD')}\n` }
  const cases = [
    ['nothing holds', {}, 79, true],
    ["the person's stop", worked(me, { stoppedAt: '2026-01-02T03:10:00+00:00' }).files, 79, false],
    ['the week', {}, 80, false],
  ] as const
  for (const [what, files, percentUsed, isNamed] of cases) {
    const { $ } = folderOf({ files: { ...files, ...waits } })
    const usage = () => Promise.resolve({ rateLimits: [{ kind: 'seven_day', percentUsed }] })
    const { result } = await end({ ...$, session: { ...$.session, usage } } as unknown as EngineInterface, endOf('failed'))
    expect([what, result.text?.includes('S2-BUILD')]).toEqual([what, isNamed])
  }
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

test('an agent that the conversation before a clear sent out is sent nothing, and its last text is filed, while the stop stands too', async () => {
  noteEnd('before-the-clear', 'clear')
  try {
    for (const stoppedAt of [null, '2026-01-02T03:10:00+00:00']) {
      const folder = cleared('before-the-clear', stoppedAt)
      const { result } = await end(folder.$, endOf('completed'))
      expect(folder.sent).toEqual([])
      expect(result).toEqual({ text: endTexts.unstructured('S1-BUILD', page) })
      expect(folder.files.get(stored)).toContain(marker)
    }
    // Where another conversation has taken the folder since, nothing is filed or logged.
    const taken = cleared('other')
    const { result } = await end(taken.$, endOf('completed'))
    expect(result).toEqual({ text: endTexts.notSentBack('S1-BUILD') })
    expect([taken.files.get(stored), taken.files.get(log), faultsIn(taken)]).toEqual([undefined, undefined, []])
    // One that this conversation sent out after the clear is sent back as in any other.
    const later = folderOf()
    expect((await end(later.$, endOf('completed'))).result).toEqual({ consumed: endTexts.sentBack('S1-BUILD') })
    expect(later.sent).toEqual([{ to: { agentId }, text: endTexts.callReport }])
  } finally {
    noteEnd('before-the-clear', 'other')
  }
})

test('where the handler throws, the end reaches the coordinator as Claude Code made it, with one fault', { timeoutMs: loadLimit }, async ($, on) => {
  const engine = makeCaller({ files: { ...worked(me).files, [`${data}/started/${agentId}.json`]: '{"agentId":' } })
  answerFrom(engine, on, me)
  mock.env(on, { HOME: '/home/ada' })
  mock.clock(on, { now: Date.UTC(2026, 0, 2, 3, 4, 5) })
  on('agent.report', (_$, e) => ({ text: e.text }))
  const reported = await $.agent.report(endOf('completed'))
  expect(reported.text).toBe(`${marker}: finished`)
  expect(faultsIn(engine)).toHaveLength(1)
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

test('of two ends close together, where Claude Code still lists the first as running, the second is the last', async () => {
  const others = { b2: ['S2-BUILD', 'running'] } as const
  const folder = folderOf({ files: { ...stoppedFiles(true, others), ...withReport }, listed: running(agentId, 'b2') })
  const first = await end(folder.$, endOf('completed'))
  expect(first.result.text).not.toContain(endTexts.canChangeNow)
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
  expect(result.text).not.toContain(endTexts.lastEnded(stopTexts.steps))
  expect(folder.called).toEqual([])
})

test('under a switch the last agent counts as at work where it ended its turn to wait for a command of its own', async () => {
  const folder = folderOf({ change: { isSentBack: true }, files: stoppedFiles(true), listed: [{ id: agentId, status: 'waiting' }] })
  const { result } = await end(folder.$, endOf('completed'))
  expect(result.text).not.toContain(endTexts.lastEnded(stopTexts.steps))
  expect(folder.called).toEqual([])
})

/** The call of Claude Code's `PushNotification` at the last end after a switch: the sentence alone, as a phone shows it. */
const notified = { tool: 'PushNotification', message: endTexts.canChangeNow, status: 'proactive' }

test('a notification that breaks changes nothing of the last end after a switch', async () => {
  const push = () => Promise.reject(new Error('PushNotification failed'))
  const folder = folderOf({ files: stoppedFiles(true), listed: running(agentId), push })
  const { result } = await end(folder.$, endOf('failed'))
  expect(result.text).toBe(`${endTexts.failed('S1-BUILD')}\n${endTexts.lastEnded(stopTexts.steps)}`)
  expect([folder.called, faultsIn(folder)]).toEqual([[notified], []])
})

test('under a switch, where a file of another agent cannot be read, the end says that nobody can tell whether it is the last', async () => {
  const files = { ...stoppedFiles(true), ...withReport, [`${data}/started/b2.json`]: '{' }
  const folder = folderOf({ files, listed: running(agentId, 'b2') })
  const { result } = await end(folder.$, endOf('completed'))
  expect(result.text).toEndWith(`\n${endTexts.notCounted}`)
  expect(result.text).toContain('started/b2.json')
  expect(result.text).not.toContain(endTexts.lastEnded(stopTexts.steps))
})

// Every way an end goes, against every state of the folder: one text each, and each true

const takenFiles = {
  ...stoppedFiles(true),
  [held]: JSON.stringify({ conversation: 'other', title: 'shop-2', work: 'shop' }),
  [ledger]: `${waitingEntry('L-1', 'S2-BUILD')}\n`,
}
/** An agent that has ended, whose damaged file keeps nobody from being told that the last one ended. */
const damaged = { [`${data}/started/b9.json`]: '{' }

/** The states of the folder, by the files that make each. */
const folders = {
  free: {},
  // As behind the handback, where the work goes on with nobody and nothing that waited is to start.
  ended: { ...worked(me, { end: '2026-01-02T03:10:00+00:00' }).files, [ledger]: `${waitingEntry('L-1', 'S2-BUILD')}\n` },
  plain: stoppedFiles(false),
  switch: { ...stoppedFiles(true), ...damaged },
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
    }),
    failed: continued(endTexts.failed(name)),
    stopped: continued(endTexts.stopped(name)),
    second: endTexts.unstructured(name, page),
    // Where a plain stop stands, nothing is sent, and its last text is filed.
    first: stands === true ? endTexts.unstructured(name, page) : endTexts.sentBack(name),
  }[way]
}

/** What the coordinator receives, where it is known whole. */
function expected(way: keyof typeof ways, state: keyof typeof folders): AgentReportResult | null {
  switch (state) {
    case 'free':
      return way === 'first' ? { consumed: ownText(way, false) } : { text: ownText(way, false) }
    case 'ended':
      return way === 'first' ? { consumed: ownText(way, null) } : { text: ownText(way, null) }
    case 'plain':
      return { text: ownText(way, true) }
    case 'switch':
      // Under a switch, each agent files its report, so one that ended without it is sent back.
      if (way === 'first') return { consumed: ownText(way, false) }
      return { text: `${ownText(way, true)}\n${endTexts.lastEnded(stopTexts.steps)}` }
    case 'unreadable':
      return way === 'first' ? { consumed: ownText(way, null) } : null
    case 'taken':
      return { text: way === 'second' || way === 'first' ? endTexts.notSentBack('S1-BUILD') : ownText(way, true) }
  }
}

test("each way of ending in each state of the folder gives one true text, the program's own", async () => {
  for (const [way, { status, change, files }] of Object.entries(ways) as [
    keyof typeof ways,
    (typeof ways)[keyof typeof ways],
  ][]) {
    for (const state of Object.keys(folders) as (keyof typeof folders)[]) {
      const cell = `${way} where ${state}`
      const listed = [...running(agentId), { id: 'b9', status: 'completed' }]
      const folder = folderOf({ change, files: { ...folders[state], ...files }, listed })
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
      // Where a message is held or refused, no text says that one continues the agent.
      if (state !== 'free') expect(text, cell).not.toContain(endTexts.continues)
      // Only the log's line that `work.json` keeps out is a fault, and only the last end after a switch notifies.
      expect(faultsIn(folder), cell).toHaveLength(state === 'unreadable' && way !== 'first' ? 1 : 0)
      expect(folder.called, cell).toEqual(state === 'switch' && way !== 'first' ? [notified] : [])
    }
  }
})
