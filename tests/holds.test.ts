// The holds: each reason for which a dispatch, or a message that would start an ended agent again, waits in the ledger
// instead of going out. A planted entry stands in for the person's stop and for the week's.
import type { AgentSpawnInput, AgentSpawnResult, EngineInterface, ToolCallInput, ToolCallResult } from 'claude-code'
import { expect, test } from 'claude-code/testing'
import { fenceOf } from '../mod/core/report.ts'
import type { DispatchHold } from '../mod/core/types.ts'
import { answerAgentCall, answerSpawn } from '../mod/events/dispatch.ts'
import { makeRegistry, startSteps } from '../mod/ops/registry.ts'
import { holdTexts } from '../mod/text/dispatch.ts'
import { messageTexts } from '../mod/text/messages.ts'
import { data, makeCaller, me, worked } from './caller.ts'

const shop = `${data}/shop`
const ledger = `${shop}/ledger/0001.jsonl`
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

/** The work `shop`, held by this conversation, with what the person asked for and the files given. */
function folderOf(files: Readonly<Record<string, string>> = {}) {
  const engine = makeCaller({ files: { ...worked(me).files, [`${shop}/request.md`]: 'A till that adds up tea.\n', ...files } })
  engine.state.set('heldWork', 'shop')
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

/** The `Agent` call that sends out CHECK, through the handler with the holds given. */
async function dispatch($: EngineInterface, holds: readonly DispatchHold[]) {
  const e = {
    tool: 'Agent',
    tool_use_id: 'u1',
    subagent_type: 'general-purpose',
    name: 'CHECK',
    description: 'check of shop-1',
    prompt: 'The till stands in src/till.ts.',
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
  description: 'check of shop-1',
  subagentType: 'general-purpose',
  provider: { plugin: 'orchestra@inline', tier: 'user' },
  parentModel: 'claude-opus-5-5',
  background: true,
  fork: false,
  resume: { agentId: 'a1' },
} as const

/** A message, with the prompt it brings, that starts the ended agent `a1` again, through the handler with the holds given. */
async function resume($: EngineInterface, holds: readonly DispatchHold[], { prompt }: { readonly prompt: string } = resumeInput) {
  const e = { ...resumeInput, prompt }
  const starts: AgentSpawnInput[] = []
  const goOn = (input: AgentSpawnInput): Promise<AgentSpawnResult> => {
    starts.push(input)
    return Promise.resolve({ model: 'claude-opus-5-5', agentId: 'a1' })
  }
  return { result: await answerSpawn($, e, run(goOn), holds, startSteps($)), starts }
}

/** A message as `SendMessage` records it in the messages file, below its heading of `at`. */
const kept = (at: string, text: string, isFromAgent = false): string =>
  `${messageTexts.heading(at, 2, 'CHECK', isFromAgent)}\n\n\`\`\`\n${text}\n\`\`\`\n`

const linesOf = (files: ReadonlyMap<string, string>): unknown[] =>
  (files.get(ledger) ?? '')
    .split('\n')
    .filter((line) => line !== '')
    .map((line) => JSON.parse(line) as unknown)

/** The agent CHECK, `a1`, which has ended, with what its spawn noted. */
const ended = {
  [`${shop}/agents/CHECK.json`]: JSON.stringify({
    name: 'CHECK',
    session: 'shop-1',
    state: 'reported',
    report: null,
    agentId: 'a1',
  }),
  [`${data}/started/a1.json`]: JSON.stringify({
    agentId: 'a1',
    workspace: '/shop',
    work: 'shop',
    name: 'CHECK',
    type: 'general-purpose',
    session: 'shop-1',
    conversation: me,
    dispatchedAt: '2026-01-02T03:04:05+00:00',
  }),
}

test("a held dispatch starts no agent, stands in the ledger under its trigger, and answers with the entry's sentence", async () => {
  const folder = folderOf()
  const hold = stopping()
  const { result, made } = await dispatch(folder.$, [hold])
  expect([made, result, hold.asked]).toEqual([[], { deny: sentence }, ['CHECK']])
  expect(linesOf(folder.files)).toEqual([
    expect.objectContaining({
      id: 'L-1',
      event: 'open',
      kind: 'dispatch',
      trigger: 'go-on',
      agent: 'CHECK',
      holder: 'coordinator',
      text: holdTexts.dispatch('CHECK'),
    }),
  ])
  // A dispatch that waits is an entry, and no record of an agent that runs.
  expect(folder.files.has(`${shop}/agents/CHECK.json`)).toBe(false)
  // With the entry out, it starts.
  const free = await dispatch(folder.$, [])
  expect(free.made).toHaveLength(1)
})

test("the person's stop holds a check after override, which passes no hold", async () => {
  const folder = folderOf(worked(me, { stoppedAt: '2026-01-02T03:04:05+00:00' }).files)
  folder.state.set('passOnce', 'the person agreed')
  const { result, made } = await dispatch(folder.$, makeRegistry(folder.$).dispatchHolds)
  const held =
    'Nothing new starts until the person goes on, so CHECK waits in the ledger; orchestra names it then. ' +
    'Where they have told you to go on, call `stop` with "goOn" at true, which lifts the stop, and then make the same call again.'
  expect([made, result]).toEqual([[], { deny: held }])
  expect(linesOf(folder.files)).toEqual([expect.objectContaining({ kind: 'dispatch', agent: 'CHECK' })])
})

test('a held message that holds a fenced block is named by its time, and its entry closes as it starts the agent', async () => {
  const messages = `${shop}/messages/CHECK.md`
  const at = '2026-01-02T03:04:05+00:00'
  const text = 'Use this:\n```\nx\n```'
  // As `recordMessage` writes it: a fence longer than any run of backticks in the text.
  const fence = fenceOf(text)
  const file = `${messageTexts.heading(at, 2, 'CHECK', false)}\n\n${fence}\n${text}\n${fence}\n`
  const folder = folderOf({ ...ended, [messages]: file })
  await resume(folder.$, [stopping()], { prompt: text })
  expect(linesOf(folder.files)).toEqual([
    expect.objectContaining({
      kind: 'message',
      text: `Send CHECK again the message of ${at} that ${messages} marks as not delivered.`,
    }),
  ])
  await resume(folder.$, [], { prompt: text })
  expect(linesOf(folder.files)).toEqual([
    expect.objectContaining({ event: 'open' }),
    expect.objectContaining({ id: 'L-1', event: 'close' }),
  ])
})

test('the same message held again, and so kept twice, finds the entry of its first and opens no second one', async () => {
  const messages = `${shop}/messages/CHECK.md`
  const first = kept('2026-01-02T03:04:05+00:00', 'Blue.')
  const folder = folderOf({ ...ended, [messages]: first })
  await resume(folder.$, [stopping()], { prompt: 'Blue.' })
  // As `SendMessage` marks the first not delivered, and records the second below it.
  const unsent = messageTexts.notDelivered('2026-01-02T03:04:05+00:00', 'held')
  folder.files.set(messages, `${first}\n${unsent}\n\n${kept('2026-01-02T03:06:05+00:00', 'Blue.')}`)
  await resume(folder.$, [stopping()], { prompt: 'Blue.' })
  expect(linesOf(folder.files)).toEqual([
    expect.objectContaining({
      id: 'L-1',
      text: `Send CHECK again the message of 2026-01-02T03:04:05+00:00 that ${messages} marks as not delivered.`,
    }),
  ])
})

test('where the ledger cannot take the entry, nothing starts, and the answer names the line that keeps it out', async () => {
  const damaged = { [ledger]: '{"id":\n' }
  const sent = folderOf(damaged)
  const held = await dispatch(sent.$, [stopping()])
  const messages = { [`${shop}/messages/CHECK.md`]: kept('2026-01-02T03:04:05+00:00', 'Blue.') }
  const messaged = folderOf({ ...ended, ...messages, ...damaged })
  const resumed = await resume(messaged.$, [stopping()])
  for (const { result } of [held, resumed]) {
    expect(result.deny).toContain('CHECK did not start, and orchestra could not write down that it waits:')
    expect(result.deny).toContain(`${ledger}, line 1,`)
  }
  expect([held.made, resumed.starts]).toEqual([[], []])
  expect([sent.files.get(ledger), messaged.files.get(ledger)]).toEqual([damaged[ledger], damaged[ledger]])
})

test('after a clear, a message that starts an agent again writes nothing where a third conversation took the folder', async () => {
  const index = JSON.parse(ended[`${data}/started/a1.json`]) as object
  const record = `${shop}/agents/CHECK.json`
  const folder = folderOf({
    ...ended,
    ...worked('third').files,
    [`${data}/started/a1.json`]: JSON.stringify({ ...index, conversation: 'before-the-clear' }),
  })
  folder.state.delete('heldWork')
  const { starts } = await resume(folder.$, [])
  expect(starts).toHaveLength(1)
  expect(folder.files.get(record)).toBe(ended[record])
})

test('a message to an agent that checks nothing is asked of no entry', async () => {
  const folder = folderOf()
  const hold = stopping()
  const { starts } = await resume(folder.$, [hold])
  expect([starts.length, hold.asked]).toEqual([1, []])
})

/** What answers a held call that no ledger keeps. */
const unkept = (who: string, event = 'the person goes on'): string =>
  `${who} did not start: it has to wait until ${event}. Nothing waits for it in the ledger, so make the same call again then.`

test('a held message that no messages file holds, as one sent by a ref, opens no entry, and its answer says to send it again', async () => {
  const messages = `${shop}/messages/CHECK.md`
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
    const folder = folderOf(files)
    const { result, starts } = await resume(folder.$, [stopping()], { prompt })
    expect([starts, result, linesOf(folder.files)]).toEqual([[], { deny: unkept('CHECK') }, []])
  }
})

test('a message held until the limit resets waits in the ledger, and one that no file keeps is answered with what it waits for', async () => {
  const messages = { [`${shop}/messages/CHECK.md`]: kept('2026-01-02T03:04:05+00:00', 'Blue.') }
  const folder = folderOf({ ...ended, ...messages })
  const { result, starts } = await resume(folder.$, [stopping('reset')])
  expect([starts, result]).toEqual([[], { deny: sentence }])
  expect(linesOf(folder.files)).toEqual([expect.objectContaining({ kind: 'message', trigger: 'reset' })])

  const without = await resume(folderOf(ended).$, [stopping('reset')])
  expect(without).toEqual({ result: { deny: unkept('CHECK', 'the week lets new agents start again') }, starts: [] })
})
