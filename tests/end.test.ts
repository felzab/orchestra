// The end of whoever checks the work: what Claude receives, the answer that is filed, the end by error and the dispatch that
// waits for a free place. The payloads are those recorded with Claude Code 2.1.352, with the agent's id made orchestra's.
import type { AgentReportInput, AgentReportResult, EngineInterface } from 'claude-code'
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
const record = `${shop}/agents/CHECK.json`
const ledger = `${shop}/ledger/0001.jsonl`
const log = `${shop}/log/0001.jsonl`
const marker = 'PERIWINKLE'
const heardAt = '2026-01-02T03:00:00+00:00'
const page = reportPage(shop, 'CHECK', 1)
const stored = reportFile(shop, 'CHECK', 1)
const provider = { plugin: 'orchestra@inline', tier: 'user' } as const

/** The recorded end of each status, of the agent CHECK, its text holding the marker. */
const endOf = (status: AgentReportInput['status']): AgentReportInput => ({
  agentId,
  subagentType: 'general-purpose',
  status,
  provider,
  text: answer,
})

const answer = `${marker}: finished`
/** The answer of round 1 as an earlier end of the same round filed it. */
const answered = (text = answer) => ({ [stored]: JSON.stringify({ name: 'CHECK', round: 1, at: '2026-01-02T03:04:05+00:00', unstructured: text }) })

/**
 * The work `shop`, held by this conversation, in which CHECK of `agentId` runs in round 1, with the record's fields
 * and the files given.
 */
function folderOf({
  change = {},
  files = {},
  listed = [],
  push = () => Promise.resolve({ result: { pushSent: false }, text: 'Not sent: Remote Control inactive.' }),
}: {
  readonly change?: object
  readonly files?: Readonly<Record<string, string>>
  /** What Claude Code lists of its agents. */
  readonly listed?: readonly { id: string; status: string; cost?: { usd: number } }[]
  /** What `$.tool.call` answers. */
  readonly push?: () => Promise<unknown>
} = {}) {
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
  const helper = { name: 'CHECK', session: 'shop-1', state: 'running', report: null, agentId, rounds: 1 }
  const engine = makeCaller({
    files: {
      ...worked(me).files,
      [`${data}/started/${agentId}.json`]: JSON.stringify(index),
      [record]: JSON.stringify({ ...helper, ...change }),
      ...files,
    },
  })
  engine.state.set(`lastEventAt#${agentId}`, heardAt)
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
    prompt: {
      submit: ({ text }: { text: string }) => {
        submitted.push(text)
        return Promise.resolve({ text })
      },
    },
    agent: { list: () => Promise.resolve(listed) },
  } as unknown as EngineInterface
  return { ...engine, $, submitted, called }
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

test('the answer of whoever checks reaches Claude whole, is filed as it stands and is named in the log', async () => {
  const folder = folderOf()
  const { result, beneath } = await end(folder.$, endOf('completed'))
  expect(beneath).toHaveLength(1)
  expect(result).toEqual({ text: endTexts.answered('CHECK', answer, page) })
  expect(result.text).toContain(answer)
  expect(JSON.parse(folder.files.get(stored) ?? '{}')).toMatchObject({ name: 'CHECK', round: 1, unstructured: answer })
  expect(folder.files.get(page)).toContain(answer)
  // The record is written once, with the state, the page and the time the agent was last heard of.
  expect(recordOf(folder.files)).toMatchObject({ state: 'reported', report: page, lastEventAt: heardAt })
  expect(linesOf(folder.files, log).map(({ kind }) => kind)).toEqual(['reported'])
})

test('of two answers in one round the longer one counts, and a shorter one stands behind it', async () => {
  const cases = [
    ['My report stands.', `${answer}, all of it`, `${answer}, all of it\n\nMy report stands.`],
    [`${answer}, and more now`, 'Too early.', `${answer}, and more now`],
  ] as const
  for (const [text, before, whole] of cases) {
    const folder = folderOf({ files: answered(before) })
    const { result } = await end(folder.$, { ...endOf('completed'), text })
    expect(result).toEqual({ text: endTexts.answered('CHECK', whole, page) })
    expect(JSON.parse(folder.files.get(stored) ?? '{}')).toMatchObject({ unstructured: whole })
  }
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
    const folder = folderOf({ change: { use }, listed })
    await end(folder.$, endOf('completed'))
    expect([name, recordOf(folder.files)]).toMatchObject([name, { state: 'reported', use: holds }])
    expect([name, recordOf(folder.files).tokens]).toEqual([name, usd === undefined ? undefined : usd * 40_000])
  }
})

test('one that breaks or is stopped after its answer has answered all the same', async () => {
  for (const status of ['failed', 'stopped'] as const) {
    const folder = folderOf({ files: answered() })
    expect((await end(folder.$, endOf(status))).result).toEqual({ text: endTexts.answerStands('CHECK', page) })
    expect(recordOf(folder.files)).toMatchObject({ state: 'reported', report: page })
  }
})

test('a key in the answer is filed nowhere, and does not reach Claude', async () => {
  const key = ['ghp', 'Zq7Rw2Lx9Tb4'.repeat(3)].join('_')
  const folder = folderOf()
  const { result } = await end(folder.$, { ...endOf('completed'), text: `curl -H "token ${key}" exited 0` })
  expect(folder.files.get(stored)).toBeDefined()
  for (const path of [stored, page]) expect(folder.files.get(path), path).not.toContain(key)
  expect(result.text).not.toContain(key)
})

test('an agent that ends with an error or was stopped is stored so, with none of its text anywhere', async () => {
  for (const state of ['failed', 'stopped'] as const) {
    const folder = folderOf()
    const { result } = await end(folder.$, endOf(state))
    expect(result).toEqual({ text: `${endTexts[state]('CHECK')} ${endTexts.continues}` })
    expect(recordOf(folder.files)).toMatchObject({ state, lastEventAt: heardAt })
    expect(linesOf(folder.files, log)).toEqual([expect.objectContaining({ kind: 'ended', state })])
    for (const path of [record, log]) expect(folder.files.get(path), path).not.toContain(marker)
  }
})

test("an end by error whose stored answer cannot be read, or whose record cannot be written, still gives the program's text", async () => {
  const unread = await end(folderOf({ files: { [stored]: '{' } }).$, endOf('failed'))
  expect(unread.result).toEqual({ text: `${endTexts.failed('CHECK')} ${endTexts.continues}` })
  // The record goes on reading running, and the agent whose end this is counts as none that still works.
  const folder = folderOf({ files: stoppedFiles(true), listed: running(agentId) })
  const write = (path: string, text: string): Promise<void> =>
    path.startsWith(`${shop}/agents/`)
      ? Promise.reject(new Error('ENOSPC: no space left on device, write'))
      : folder.$.fs.write(path, text)
  const $ = { ...folder.$, fs: { ...folder.$.fs, write } } as unknown as EngineInterface
  const { result } = await end($, endOf('failed'))
  expect(result).toEqual({ text: `${endTexts.failed('CHECK')}\n${endTexts.lastEnded(stopTexts.steps)}` })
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
    waitingEntry('L-1', 'CHECK-2'),
    waitingEntry('L-2', 'CHECK-3'),
    waitingEntry('L-3', 'CHECK-4'),
    // One that waits for the person to go on is not named here.
    waitingEntry('L-4', 'CHECK-5', 'go-on'),
  ]
  const folder = folderOf({ files: { [ledger]: `${lines.join('\n')}\n` } })
  const all = [
    { agent: 'CHECK-2', id: 'L-1' },
    { agent: 'CHECK-3', id: 'L-2' },
    { agent: 'CHECK-4', id: 'L-3' },
  ]
  for (const status of ['stopped', 'failed', 'stopped'] as const) {
    const { result } = await end(folder.$, endOf(status))
    expect(lastLine(result.text)).toBe(endTexts.slotFree(all))
  }
  expect(folder.submitted).toEqual([])
})

test('while the stop stands or the week holds, an end names no waiting dispatch, and a ledger that cannot be read costs the line alone', async () => {
  const waits = { [ledger]: `${waitingEntry('L-1', 'CHECK-2')}\n` }
  const cases = [
    ['nothing holds', {}, 79, true],
    ["the person's stop", worked(me, { stoppedAt: '2026-01-02T03:10:00+00:00' }).files, 79, false],
    ['the week', {}, 80, false],
  ] as const
  for (const [what, files, percentUsed, isNamed] of cases) {
    const { $ } = folderOf({ files: { ...files, ...waits } })
    const usage = () => Promise.resolve({ rateLimits: [{ kind: 'seven_day', percentUsed }] })
    const { result } = await end({ ...$, session: { ...$.session, usage } } as unknown as EngineInterface, endOf('failed'))
    expect([what, result.text?.includes('CHECK-2')]).toEqual([what, isNamed])
  }
  const unread = folderOf({ files: { [ledger]: '{\n' } })
  const broken = await end(unread.$, endOf('failed'))
  expect(broken.result).toEqual({ text: `${endTexts.failed('CHECK')} ${endTexts.continues}` })
  expect(faultsIn(unread)).toHaveLength(1)
})

/** The work `shop` after a clear: the folder's file names `holder`, and CHECK was sent out before the clear. */
function cleared(holder: string, stoppedAt: string | null = null) {
  const folder = folderOf({ files: worked(holder, { stoppedAt }).files, listed: running(agentId) })
  const index = JSON.parse(folder.files.get(`${data}/started/${agentId}.json`) ?? '{}') as Record<string, unknown>
  folder.files.set(`${data}/started/${agentId}.json`, JSON.stringify({ ...index, conversation: 'before-the-clear' }))
  return folder
}

test('the answer of one that the conversation before a clear sent out is filed too, and nothing once another conversation has the folder', async () => {
  noteEnd('before-the-clear', 'clear')
  try {
    for (const stoppedAt of [null, '2026-01-02T03:10:00+00:00']) {
      const folder = cleared('before-the-clear', stoppedAt)
      const { result } = await end(folder.$, endOf('completed'))
      expect(result).toEqual({ text: endTexts.answered('CHECK', answer, page) })
      expect(folder.files.get(stored)).toContain(marker)
    }
    const taken = cleared('other')
    const { result } = await end(taken.$, endOf('completed'))
    expect(result).toEqual({ text: endTexts.notKept('CHECK') })
    expect([taken.files.get(stored), taken.files.get(log), faultsIn(taken)]).toEqual([undefined, undefined, []])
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
      type: 'general-purpose',
      session: 'shop-1',
      conversation: me,
      dispatchedAt: '2026-01-02T03:04:05+00:00',
    })
    files[`${shop}/agents/${name}.json`] = JSON.stringify({ name, session: 'shop-1', state, report: null, agentId: id })
  }
  return files
}

const running = (...ids: string[]) => ids.map((id) => ({ id, status: 'running' }))

test('of two ends close together, where Claude Code still lists the first as running, the second is the last', async () => {
  const others = { b2: ['CHECK-2', 'running'] } as const
  const folder = folderOf({ files: stoppedFiles(true, others), listed: running(agentId, 'b2') })
  const first = await end(folder.$, endOf('completed'))
  expect(first.result.text).not.toContain(endTexts.canChangeNow)
  // CHECK-2 ends with an error, while CHECK, whose end has written its record, is still listed as running.
  const second = await end(folder.$, { ...endOf('failed'), agentId: 'b2' })
  expect(second.result.text).toBe(`${endTexts.failed('CHECK-2')}\n${endTexts.lastEnded(stopTexts.steps)}`)
})

test('under a switch an agent that answered and waits for its own work counts as at work, and nobody is notified', async () => {
  // CHECK-2 answered and ended its turn while its command runs on, which Claude Code lists as waiting.
  const others = { b2: ['CHECK-2', 'reported'] } as const
  const listed = [...running(agentId), { id: 'b2', status: 'waiting' }]
  const folder = folderOf({ files: stoppedFiles(true, others), listed })
  const { result } = await end(folder.$, endOf('completed'))
  expect(result.text).not.toContain(endTexts.lastEnded(stopTexts.steps))
  expect(folder.called).toEqual([])
})

test('under a switch the last agent counts as at work where it ended its turn to wait for a command of its own', async () => {
  const folder = folderOf({ files: stoppedFiles(true), listed: [{ id: agentId, status: 'waiting' }] })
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
  expect(result.text).toBe(`${endTexts.failed('CHECK')}\n${endTexts.lastEnded(stopTexts.steps)}`)
  expect([folder.called, faultsIn(folder)]).toEqual([[notified], []])
})

test('under a switch, where a file of another agent cannot be read, the end says that nobody can tell whether it is the last', async () => {
  const files = { ...stoppedFiles(true), [`${data}/started/b2.json`]: '{' }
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
  [ledger]: `${waitingEntry('L-1', 'CHECK-2')}\n`,
}
/** An agent that has ended, whose damaged file keeps nobody from being told that the last one ended. */
const damaged = { [`${data}/started/b9.json`]: '{' }

/** The states of the folder, by the files that make each. */
const folders = {
  free: {},
  // As behind the closing message, where the work goes on with nobody and nothing that waited is to start.
  ended: { ...worked(me, { end: '2026-01-02T03:10:00+00:00' }).files, [ledger]: `${waitingEntry('L-1', 'CHECK-2')}\n` },
  plain: stoppedFiles(false),
  switch: { ...stoppedFiles(true), ...damaged },
  unreadable: { [`${shop}/work.json`]: '{' },
  taken: takenFiles,
} as const

/** How the agent ends: its status, and the files beside. */
const ways = {
  answered: { status: 'completed', files: {} },
  failed: { status: 'failed', files: {} },
  stopped: { status: 'stopped', files: {} },
  'stopped behind its answer': { status: 'stopped', files: answered() },
} as const

/** The end's own text in a folder that nobody took. `stands` is whether the person's stop does. */
function ownText(way: keyof typeof ways, stands: boolean | null): string {
  const name = 'CHECK'
  const continued = (text: string) => (stands === false ? `${text} ${endTexts.continues}` : text)
  return {
    answered: endTexts.answered(name, answer, page),
    failed: continued(endTexts.failed(name)),
    stopped: continued(endTexts.stopped(name)),
    'stopped behind its answer': endTexts.answerStands(name, page),
  }[way]
}

/** What Claude receives, where it is known whole. */
function expected(way: keyof typeof ways, state: keyof typeof folders): string | null {
  switch (state) {
    case 'free':
      return ownText(way, false)
    case 'ended':
      return ownText(way, null)
    case 'plain':
      return ownText(way, true)
    case 'switch':
      return `${ownText(way, true)}\n${endTexts.lastEnded(stopTexts.steps)}`
    case 'unreadable':
      return null
    case 'taken':
      return way === 'answered' ? endTexts.notKept('CHECK') : ownText(way, true)
  }
}

test('each way of ending in each state of the folder gives one true text', async () => {
  for (const [way, { status, files }] of Object.entries(ways) as [keyof typeof ways, (typeof ways)[keyof typeof ways]][]) {
    for (const state of Object.keys(folders) as (keyof typeof folders)[]) {
      const cell = `${way} where ${state}`
      const listed = [...running(agentId), { id: 'b9', status: 'completed' }]
      const folder = folderOf({ files: { ...folders[state], ...files }, listed })
      const { result } = await end(folder.$, endOf(status))
      const text = result.text ?? ''
      const whole = expected(way, state)
      if (whole === null) {
        // Nobody knows whether a stop stands, so none is claimed, and the file is named.
        expect(text, cell).toStartWith(`${ownText(way, null)}\n`)
        expect(text.split('\n').at(-1), cell).toContain('work.json')
      } else {
        expect(text, cell).toBe(whole)
      }
      if (way !== 'answered' || state === 'taken') expect(text, cell).not.toContain(marker)
      // Where a message is held or refused, no text says that one continues the agent.
      if (state !== 'free') expect(text, cell).not.toContain(endTexts.continues)
      // Only the log's line that `work.json` keeps out is a fault, and only the last end after a switch notifies.
      expect(faultsIn(folder), cell).toHaveLength(state === 'unreadable' ? 1 : 0)
      expect(folder.called, cell).toEqual(state === 'switch' ? [notified] : [])
    }
  }
})
