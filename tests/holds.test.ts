// The holds: each reason for which a dispatch, or a message that would start an ended agent again, waits in the ledger
// instead of going out. A planted entry stands in for the person's stop, which a later session registers.
import type { AgentSpawnInput, AgentSpawnResult, EngineInterface, ToolCallInput, ToolCallResult } from 'claude-code'
import { expect, test } from 'claude-code/testing'
import { renderOrder } from '../mod/core/order.ts'
import { briefFile } from '../mod/core/paths.ts'
import { fenceOf } from '../mod/core/report.ts'
import type { PlannedItem } from '../mod/core/records.ts'
import type { DispatchHold } from '../mod/core/types.ts'
import { answerAgentCall, answerSpawn } from '../mod/events/dispatch.ts'
import { makeRegistry, startSteps } from '../mod/ops/registry.ts'
import { holdTexts } from '../mod/text/dispatch.ts'
import { messageTexts } from '../mod/text/messages.ts'
import { data, makeCaller, me, worked } from './caller.ts'

const shop = `${data}/shop`
const ledger = `${shop}/ledger/0001.jsonl`
const item: PlannedItem = { id: 'S1', title: 'The till', paths: ['src/till.ts'], requirements: [], premises: [] }
const sentence = 'The person has stopped the work: it waits until they go on.'

/** A planted entry that holds every agent back, and says which it was asked about. */
function stopping(trigger = 'go-on'): DispatchHold & { readonly asked: string[] } {
  const asked: string[] = []
  return {
    name: 'planted',
    asked,
    ask: (_scope, agent) => {
      asked.push(agent)
      return Promise.resolve({ trigger, sentence })
    },
  }
}

/** The work `shop`, held by this conversation, with the order of S1-BUILD and the files given. */
async function folderOf(files: Readonly<Record<string, string>> = {}) {
  const engine = makeCaller({ files: { ...worked(me).files, ...files } })
  const order = {
    name: 'S1-BUILD',
    job: 'build',
    item,
    base: null,
    root: '/plugin',
    isPlanSession: false,
    goalAdditions: null,
    places: [],
    requirements: [],
    workFolder: shop,
    treeSetup: { value: null, source: 'default' },
    earlier: null,
    checklists: [],
    notes: null,
  } as const
  engine.files.set(briefFile(shop, 'S1-BUILD'), await renderOrder(order, []))
  const $ = {
    ...engine.$,
    plugin: { root: '/plugin' },
    agent: { list: () => Promise.resolve([]) },
  } as unknown as EngineInterface
  return { ...engine, $ }
}

const run = <E, R>(goOn: (e: E) => Promise<R>) => ({
  signal: new AbortController().signal,
  budget: { remainingMs: 40_000 },
  know: () => undefined,
  goOn,
})

/** The `Agent` call `brief` gives for S1-BUILD, or with the fields given changed, through the handler with the holds given. */
async function dispatch($: EngineInterface, holds: readonly DispatchHold[], changed: Record<string, unknown> = {}) {
  const e = {
    tool: 'Agent',
    tool_use_id: 'u1',
    subagent_type: 'orchestra:writer',
    name: 'S1-BUILD',
    description: 'build of S1',
    prompt: 'Your order.',
    ...changed,
  } as unknown as ToolCallInput
  const made: ToolCallInput[] = []
  const goOn = (call: ToolCallInput): Promise<ToolCallResult> => {
    made.push(call)
    return Promise.resolve({ result: 'started' })
  }
  return { result: await answerAgentCall($, e, run(goOn), holds, startSteps($)), made }
}

/** A spawn that starts the ended agent `a1` again by a message. */
const resumeInput = {
  tool_use_id: 'u2',
  prompt: 'Blue.',
  description: 'build of S1',
  subagentType: 'orchestra:writer',
  provider: { plugin: 'orchestra@inline', tier: 'user' },
  parentModel: 'claude-opus-5-5',
  background: true,
  fork: false,
  resume: { agentId: 'a1' },
} as const

/**
 * A message that starts the ended agent `a1` again, through the handler with the holds given. `changed` holds the fields
 * of the spawn that differ, such as its type.
 */
async function resume($: EngineInterface, holds: readonly DispatchHold[], changed: Partial<AgentSpawnInput> = {}) {
  const e = {
    ...resumeInput,
    ...changed,
    provider: resumeInput.provider,
    resume: resumeInput.resume,
  } as AgentSpawnInput
  const starts: AgentSpawnInput[] = []
  const goOn = (input: AgentSpawnInput): Promise<AgentSpawnResult> => {
    starts.push(input)
    return Promise.resolve({ model: 'claude-opus-5-5', agentId: 'a1' })
  }
  return { result: await answerSpawn($, e, run(goOn), holds, startSteps($)), starts }
}

/** A message as `SendMessage` records it in the messages file, below its heading of `at`. */
const kept = (at: string, text: string, isFromAgent = false): string =>
  `${messageTexts.heading(at, 2, 'S1-BUILD', isFromAgent)}\n\n\`\`\`\n${text}\n\`\`\`\n`

const linesOf = (files: ReadonlyMap<string, string>): unknown[] =>
  (files.get(ledger) ?? '')
    .split('\n')
    .filter((line) => line !== '')
    .map((line) => JSON.parse(line) as unknown)

/** The agent S1-BUILD, `a1`, which has ended, with what its spawn noted. */
const ended = {
  [`${shop}/agents/S1-BUILD.json`]: JSON.stringify({
    name: 'S1-BUILD',
    session: 'shop-1',
    state: 'reported',
    report: null,
    agentId: 'a1',
  }),
  [`${data}/started/a1.json`]: JSON.stringify({
    agentId: 'a1',
    workspace: '/shop',
    work: 'shop',
    name: 'S1-BUILD',
    type: 'orchestra:writer',
    session: 'shop-1',
    conversation: me,
    dispatchedAt: '2026-01-02T03:04:05+00:00',
  }),
}

test("a held dispatch starts no agent, stands in the ledger under its trigger, and answers with the entry's sentence", async () => {
  const folder = await folderOf()
  const hold = stopping()
  const { result, made } = await dispatch(folder.$, [hold])
  expect([made, result, hold.asked]).toEqual([[], { deny: sentence }, ['S1-BUILD']])
  expect(linesOf(folder.files)).toEqual([
    expect.objectContaining({
      id: 'L-1',
      event: 'open',
      kind: 'dispatch',
      trigger: 'go-on',
      agent: 'S1-BUILD',
      holder: 'coordinator',
      text: holdTexts.dispatch('S1-BUILD'),
    }),
  ])
  // A dispatch that waits is an entry, and no record of an agent that runs.
  expect(folder.files.has(`${shop}/agents/S1-BUILD.json`)).toBe(false)
  // With the entry out, it starts.
  const free = await dispatch(folder.$, [])
  expect(free.made).toHaveLength(1)
})

test('a call without an order that override passes still waits where an entry holds it, and starts nothing', async () => {
  const cases = [
    [{ name: 'S9-BUILD' }, 'S9-BUILD'],
    [{ name: undefined }, 'orchestra:writer'],
  ] as const
  for (const [changed, what] of cases) {
    const folder = await folderOf()
    folder.state.set('passOnce', 'the person agreed')
    const hold = stopping()
    const { result, made } = await dispatch(folder.$, [hold], changed)
    expect([what, made, result]).toEqual([what, [], { deny: sentence }])
    expect(linesOf(folder.files)).toEqual([
      expect.objectContaining({
        id: 'L-1',
        kind: 'dispatch',
        trigger: 'go-on',
        holder: 'coordinator',
        text: `Dispatch ${what}: make the same Agent call again, and its refusal needs passing once more.`,
        ...(changed.name === undefined ? {} : { agent: changed.name }),
      }),
    ])
  }
})

test("the person's stop holds an ordered dispatch after override and under unchecked, which pass no hold", async () => {
  for (const pass of ['override', 'unchecked'] as const) {
    const folder = await folderOf(worked(me, { stoppedAt: '2026-01-02T03:04:05+00:00' }).files)
    if (pass === 'override') folder.state.set('passOnce', 'the person agreed')
    else {
      folder.state.set('heldWork', 'shop')
      folder.state.set('uncheckedSession', 'shop-1')
    }
    const { result, made } = await dispatch(folder.$, makeRegistry(folder.$).dispatchHolds)
    const held =
      'Nothing new starts until the person goes on, so S1-BUILD waits in the ledger; orchestra names it then. ' +
      'Where they have told you to go on, call `stop` with "goOn" at true, which lifts the stop, and then make the same call again.'
    expect([pass, made, result]).toEqual([pass, [], { deny: held }])
    expect(linesOf(folder.files)).toEqual([expect.objectContaining({ kind: 'dispatch', agent: 'S1-BUILD' })])
  }
})

test('a call without an order held twice at its call and once at its spawn has one entry, in the words of its call', async () => {
  const folder = await folderOf()
  const hold = stopping()
  for (const time of [1, 2]) {
    folder.state.set('passOnce', 'the person agreed')
    const { made } = await dispatch(folder.$, [hold], { name: 'S9-BUILD' })
    expect([time, made]).toEqual([time, []])
  }
  // Passed once more, its call went on, and the hold stands at its spawn.
  const spawn = { ...resumeInput, name: 'S9-BUILD', resume: undefined } as unknown as AgentSpawnInput
  const starts: unknown[] = []
  const spawned = await answerSpawn(
    folder.$,
    spawn,
    run((input: AgentSpawnInput): Promise<AgentSpawnResult> => {
      starts.push(input)
      return Promise.resolve({ model: 'claude-opus-5-5', agentId: 'a9' })
    }),
    [hold],
    startSteps(folder.$),
  )
  expect([starts, spawned]).toEqual([[], { deny: sentence }])
  expect(linesOf(folder.files)).toEqual([
    expect.objectContaining({
      id: 'L-1',
      agent: 'S9-BUILD',
      text: 'Dispatch S9-BUILD: make the same Agent call again, and its refusal needs passing once more.',
    }),
  ])
})

test('a held message that holds a fenced block is named by its time, and its entry closes as it starts the agent', async () => {
  const messages = `${shop}/messages/S1-BUILD.md`
  const at = '2026-01-02T03:04:05+00:00'
  const text = 'Use this:\n```\nx\n```'
  // As `recordMessage` writes it: a fence longer than any run of backticks in the text.
  const fence = fenceOf(text)
  const file = `${messageTexts.heading(at, 2, 'S1-BUILD', false)}\n\n${fence}\n${text}\n${fence}\n`
  const folder = await folderOf({ ...ended, [messages]: file })
  await resume(folder.$, [stopping()], { prompt: text })
  expect(linesOf(folder.files)).toEqual([
    expect.objectContaining({
      kind: 'message',
      text: `Send S1-BUILD again the message of ${at} that ${messages} marks as not delivered.`,
    }),
  ])
  await resume(folder.$, [], { prompt: text })
  expect(linesOf(folder.files)).toEqual([
    expect.objectContaining({ event: 'open' }),
    expect.objectContaining({ id: 'L-1', event: 'close' }),
  ])
})

test('the same message held again, and so kept twice, finds the entry of its first and opens no second one', async () => {
  const messages = `${shop}/messages/S1-BUILD.md`
  const first = kept('2026-01-02T03:04:05+00:00', 'Blue.')
  const folder = await folderOf({ ...ended, [messages]: first })
  await resume(folder.$, [stopping()], { prompt: 'Blue.' })
  // As `SendMessage` marks the first not delivered, and records the second below it.
  const unsent = messageTexts.notDelivered('2026-01-02T03:04:05+00:00', 'held')
  folder.files.set(messages, `${first}\n${unsent}\n\n${kept('2026-01-02T03:06:05+00:00', 'Blue.')}`)
  await resume(folder.$, [stopping()], { prompt: 'Blue.' })
  expect(linesOf(folder.files)).toEqual([
    expect.objectContaining({
      id: 'L-1',
      text: `Send S1-BUILD again the message of 2026-01-02T03:04:05+00:00 that ${messages} marks as not delivered.`,
    }),
  ])
})

test('where the ledger cannot take the entry, nothing starts, and the answer names the line that keeps it out', async () => {
  const damaged = { [ledger]: '{"id":\n' }
  const sent = await folderOf(damaged)
  const held = await dispatch(sent.$, [stopping()])
  const messages = { [`${shop}/messages/S1-BUILD.md`]: kept('2026-01-02T03:04:05+00:00', 'Blue.') }
  const messaged = await folderOf({ ...ended, ...messages, ...damaged })
  const resumed = await resume(messaged.$, [stopping()])
  for (const { result } of [held, resumed]) {
    expect(result.deny).toContain('S1-BUILD did not start, and orchestra could not write down that it waits:')
    expect(result.deny).toContain(`${ledger}, line 1,`)
  }
  expect([held.made, resumed.starts]).toEqual([[], []])
  expect([sent.files.get(ledger), messaged.files.get(ledger)]).toEqual([damaged[ledger], damaged[ledger]])
})

test('after a clear, a message that starts an agent again writes nothing where a third conversation took the folder', async () => {
  const index = JSON.parse(ended[`${data}/started/a1.json`]) as object
  const record = `${shop}/agents/S1-BUILD.json`
  const folder = await folderOf({
    ...ended,
    ...worked('third').files,
    [`${data}/started/a1.json`]: JSON.stringify({ ...index, conversation: 'before-the-clear' }),
  })
  const { starts } = await resume(folder.$, [])
  expect(starts).toHaveLength(1)
  expect(folder.files.get(record)).toBe(ended[record])
})

test("a message to an agent of a type that is not orchestra's is asked of no entry", async () => {
  const folder = await folderOf()
  const hold = stopping()
  const { starts } = await resume(folder.$, [hold], { subagentType: 'general-purpose' })
  expect([starts.length, hold.asked]).toEqual([1, []])
})

/** What answers a held call that no ledger keeps. */
const unkept = (who: string, event = 'the person goes on'): string =>
  `${who} did not start: it has to wait until ${event}. Nothing waits for it in the ledger, so make the same call again then.`

test("a held message to an agent of orchestra's type that has no record starts nothing, and its answer says to send it again", async () => {
  // The last name could be no order's, so the hold is not given it and the answer names the id.
  for (const [changed, who, asked] of [
    [{ name: 'S9-BUILD' }, 'S9-BUILD', 'S9-BUILD'],
    [{}, 'a1', ''],
    [{ name: '../x' }, 'a1', ''],
  ] as const) {
    const folder = await folderOf()
    const hold = stopping()
    const { result, starts } = await resume(folder.$, [hold], changed)
    expect([starts, result, hold.asked]).toEqual([[], { deny: unkept(who) }, [asked]])
    expect(linesOf(folder.files)).toEqual([])
  }
})

test("an agent of orchestra's type that has no record and waits for its own work is woken past every entry", async () => {
  const folder = await folderOf()
  const waiting = { list: () => Promise.resolve([{ id: 'a1', status: 'waiting' }]) }
  const hold = stopping()
  const { starts } = await resume({ ...folder.$, agent: waiting } as unknown as EngineInterface, [hold])
  expect([starts.length, hold.asked, linesOf(folder.files)]).toEqual([1, [], []])
})

test('a held message that no messages file holds, as one sent by a ref, opens no entry, and its answer says to send it again', async () => {
  const messages = `${shop}/messages/S1-BUILD.md`
  // An older message of the same words was delivered, and the agent answered it, so the file's last message is the
  // agent's own.
  const older = `${kept('2026-01-02T03:04:05+00:00', 'Go on.')}\n${kept('2026-01-02T03:05:05+00:00', 'Done.', true)}`
  const cases = [
    [ended, 'Blue.'],
    [{ ...ended, [messages]: kept('2026-01-02T03:04:05+00:00', 'Red.') }, 'Blue.'],
    [{ ...ended, [messages]: older }, 'Go on.'],
    [{ ...ended, [messages]: older }, ''],
  ] as const
  for (const [files, prompt] of cases) {
    const folder = await folderOf(files)
    const { result, starts } = await resume(folder.$, [stopping()], { prompt })
    expect([starts, result, linesOf(folder.files)]).toEqual([[], { deny: unkept('S1-BUILD') }, []])
  }
})

test('a message held until the limit resets waits in the ledger, and one that no file keeps is answered with what it waits for', async () => {
  const messages = { [`${shop}/messages/S1-BUILD.md`]: kept('2026-01-02T03:04:05+00:00', 'Blue.') }
  const folder = await folderOf({ ...ended, ...messages })
  const { result, starts } = await resume(folder.$, [stopping('reset')])
  expect([starts, result]).toEqual([[], { deny: sentence }])
  expect(linesOf(folder.files)).toEqual([expect.objectContaining({ kind: 'message', trigger: 'reset' })])

  for (const [trigger, files, event] of [
    ['reset', ended, 'the week lets new agents start again'],
    ['reset', {}, 'the week lets new agents start again'],
    // One whose record is gone, while an agent of its name lands.
    ['landed:S1-BUILD', {}, 'the merge with Git that runs at this moment ends'],
  ] as const) {
    const without = await folderOf(files)
    const answer = await resume(without.$, [stopping(trigger)], { name: 'S1-BUILD' })
    expect([trigger, answer]).toEqual([trigger, { result: { deny: unkept('S1-BUILD', event) }, starts: [] }])
  }
})

test('a message held by a landing opens no entry, though its file keeps it, and is answered in the words of its hold', async () => {
  const messages = { [`${shop}/messages/S1-BUILD.md`]: kept('2026-01-02T03:04:05+00:00', 'Blue.') }
  const folder = await folderOf({ ...ended, ...messages })
  const { result, starts } = await resume(folder.$, [stopping('landed:S1-BUILD')])
  expect([starts, result, linesOf(folder.files)]).toEqual([[], { deny: sentence }, []])
})
