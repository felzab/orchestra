// Two conversations in one folder: 'old', whose `$` these tests hold, has worked on the work 'shop', and 'new' takes over.
import type { AgentReportInput, AgentReportResult, EngineInterface } from 'claude-code'
import { expect, test } from 'claude-code/testing'
import { keyOf } from '../mod/core/paths.ts'
import type { Work } from '../mod/core/records.ts'
import { timeAt } from '../mod/core/time.ts'
import type { Call, JsonObject, Operation } from '../mod/core/types.ts'
import { answerCommand } from '../mod/events/command.ts'
import { answerReport } from '../mod/events/end.ts'
import { isOffered, setOffered } from '../mod/events/offer.ts'
import { findHeldWork, makeScope } from '../mod/events/session.ts'
import { beginTurn, takePrompt } from '../mod/events/turn.ts'
import { claimPath } from '../mod/io/claims.ts'
import { recordFault } from '../mod/io/fault.ts'
import { countsAsTyped, noteStart, settleFolder, takeFolder } from '../mod/io/holder.ts'
import { logLine } from '../mod/io/log.ts'
import { answerCall, type Run } from '../mod/ops/do.ts'
import { makeRegistry } from '../mod/ops/registry.ts'
import { holderStrings } from '../mod/text/holder.ts'
import { takeoverStrings } from '../mod/text/takeover.ts'
import { makeEngine } from './engine.ts'

const now = Date.UTC(2026, 0, 2, 3, 4, 5)
const data = '/home/ada/.local/share/orchestra'
const heldPath = `${data}/held/${await keyOf('/shop')}.json`
const start = timeAt(now - 3_600_000)
const typed = { text: 'go on', wait: false, origin: { kind: 'composer' } } as const

const shop: Work = {
  format: 1,
  name: 'shop',
  kind: 'build',
  workspace: '/shop',
  remote: null,
  pluginVersion: '1.0.0',
  createdAt: start,
  confirmed: start,
  end: null,
  sessions: [
    {
      number: 1,
      name: 'shop-1',
      branch: null,
      base: null,
      conversations: [],
      start,
      end: null,
      way: 'thorough',
      wayReason: null,
      stoppedAt: null,
    },
  ],
}

const run: Run = {
  signal: new AbortController().signal,
  budget: { remainingMs: 40_000 },
  know: () => undefined,
}

interface Started {
  readonly conversation?: string
  readonly files?: Iterable<readonly [string, string]>
  readonly state?: Iterable<readonly [string, unknown]>
  readonly answers?: readonly string[]
  /** How long after the first moment it begins. */
  readonly minutesLater?: number
  /** The agents Claude Code lists, of which `TaskStop` ends each. */
  readonly listed?: { id: string; status: string }[]
}

/** A conversation in the folder, with the files and the state it finds there. `stops` holds each id it stopped. */
async function started({
  conversation = 'old',
  files = [],
  state = [],
  answers = [],
  minutesLater = 0,
  listed = [],
}: Started = {}) {
  const engine = makeEngine({
    now: now + minutesLater * 60_000,
    conversation,
    env: { HOME: '/home/ada' },
    files: {
      '/shop/a.txt': '',
      '/plugin/.claude-plugin/plugin.json': '{"version":"1.0.0"}',
      [`${data}/shop/work.json`]: JSON.stringify(shop),
      ...Object.fromEntries(files),
    },
    answers,
  })
  for (const [key, value] of state) engine.state.set(key, value)
  const shown: string[] = []
  const toModel: string[] = []
  const stops: string[] = []
  const $ = {
    ...engine.$,
    agent: { list: () => Promise.resolve(listed) },
    tool: {
      call: (input: { task_id: string }) => {
        stops.push(input.task_id)
        const agent = listed.find(({ id }) => id === input.task_id)
        if (agent !== undefined) agent.status = 'killed'
        return Promise.resolve({ result: 'Successfully stopped task', text: 'Successfully stopped task' })
      },
    },
    plugin: { name: 'orchestra', root: '/plugin' },
    process: { run: () => Promise.reject(new Error('$.process.run(git) failed to start: ENOENT')) },
    session: {
      ...engine.$.session,
      redact: (text: string) => Promise.resolve(text),
      append: ({ message }: { message: { content: { text: string }[] } }) => {
        toModel.push(...message.content.map(({ text }) => text))
        return Promise.resolve({ message, uuid: 'u' })
      },
    },
    ui: { ...engine.$.ui, log: (text: string) => shown.push(text) },
  } as unknown as EngineInterface
  const scope = await makeScope($, run)
  let turns = 0
  const turn = async () => {
    await takePrompt($, typed, run)
    await beginTurn($, { text: 'go on', turnId: `turn-${String((turns += 1))}` }, run)
  }
  const takeOver = (title: string | null, work = 'shop', conversation = 'new') =>
    engine.files.set(heldPath, JSON.stringify({ conversation, title, work }))
  return { ...engine, $, scope, shown, toModel, stops, turn, takeOver }
}

/** The folder as 'old' holds it, with a turn of its own and a line in the log behind it. */
async function holding(given: Started = {}) {
  const old = await started(given)
  await takeFolder(old.$, old.scope, 'shop')
  await logLine(old.$, old.scope, 'configured', {})
  await old.turn()
  return old
}

const planted: Operation = {
  name: 'planted',
  summary: 'Does nothing',
  input: { type: 'object', properties: {}, additionalProperties: false },
  callers: ['coordinator'],
  changes: 'nothing',
  handler: () => Promise.resolve({ kind: 'ran', text: 'done' }),
  byHand: ['Do nothing.'],
}

const goesOn = (where: string): string =>
  `Orchestra works in ${where} now, so it writes nothing from here any more. Type /orchestra:start to go on here.`

test('a replaced conversation says once where orchestra works now, whichever work took the folder', async () => {
  const cases: [title: string | null, work: string, sentence: string][] = [
    ['Booking 2', 'shop', goesOn("the conversation 'Booking 2'")],
    [null, 'till', goesOn('another conversation')],
  ]
  for (const [title, work, sentence] of cases) {
    const old = await holding()
    expect(old.shown).toEqual([])
    old.takeOver(title, work)
    await old.turn()
    expect(old.shown).toEqual([sentence])
    expect(old.toModel).toEqual([takeoverStrings.forModel(sentence)])
    expect(old.toModel[0]).toContain(sentence)
  }
})

test('the note stands before the turn, whose first request does not wait for its start', async () => {
  const old = await holding()
  old.takeOver('Booking 2')
  await takePrompt(old.$, typed, run)
  expect([old.shown, old.toModel.length]).toEqual([[goesOn("the conversation 'Booking 2'")], 1])
  await beginTurn(old.$, { text: 'go on', turnId: 'its-turn' }, run)
  expect([old.shown.length, old.toModel.length]).toEqual([1, 1])
})

test('from the sentence on it is a plain chat: not a word more', async () => {
  const old = await holding()
  old.takeOver('Booking 2')
  await old.turn()
  await old.turn()
  old.takeOver('Booking 3', 'shop', 'third')
  await old.turn()
  expect([old.shown.length, old.toModel.length]).toEqual([1, 1])
})

test('nothing is said where the file of the folder cannot be read or names nobody, and later it is', async () => {
  const old = await holding()
  old.files.set(heldPath, '{')
  await old.turn()
  old.files.delete(heldPath)
  await old.turn()
  expect(old.shown).toEqual([])
  old.takeOver('Booking 2')
  await old.turn()
  expect(old.shown).toEqual([goesOn("the conversation 'Booking 2'")])
})

test("an agent's turn and a plain chat are told nothing", async () => {
  const old = await holding()
  old.takeOver('Booking 2')
  await beginTurn(old.$, { text: 'go on', turnId: 'of-an-agent', agentId: 'a0000000000000001' }, run)
  expect(old.shown).toEqual([])
  old.state.clear()
  await old.turn()
  expect(old.shown).toEqual([])
})

// Its own agents

/** The agents a1 as S1-BUILD and a2 as S2-BUILD, which 'old' sent out in the session `shop-1`, each with its index. */
const agentFiles = (state = 'running'): [string, string][] =>
  [1, 2].flatMap((number) => {
    const [agentId, name] = [`a${String(number)}`, `S${String(number)}-BUILD`]
    const index = {
      agentId,
      workspace: '/shop',
      work: 'shop',
      name,
      type: 'orchestra:writer',
      session: 'shop-1',
      conversation: 'old',
      dispatchedAt: start,
    }
    return [
      [`${data}/started/${agentId}.json`, JSON.stringify(index)],
      [`${data}/shop/agents/${name}.json`, JSON.stringify({ name, session: 'shop-1', state, report: null, agentId })],
    ]
  })

const bothRun = () => [
  { id: 'a1', status: 'running' },
  { id: 'a2', status: 'waiting' },
]

/** Ends an agent through the handler, as Claude Code does once `TaskStop` has stopped it. */
const endOf = ($: EngineInterface, agentId: string) => {
  const provider = { plugin: 'orchestra@inline', tier: 'user' } as const
  const e: AgentReportInput = {
    agentId,
    subagentType: 'orchestra:writer',
    status: 'stopped',
    provider,
    text: 'stopped',
  }
  const goOn = (input: AgentReportInput): Promise<AgentReportResult> => Promise.resolve({ text: input.text })
  return answerReport($, e, { ...run, goOn })
}

test('the look that finds the folder taken stops its agents and writes nothing, also where the other ended', async () => {
  const ends: [string, Partial<Work>][] = [
    ['open', {}],
    ['session ended', { sessions: shop.sessions.map((one) => ({ ...one, end: start })) }],
    ['work ended', { end: { at: start, how: 'done' } }],
  ]
  for (const [label, change] of ends) {
    const old = await holding({ files: agentFiles(), listed: bothRun() })
    old.files.set(`${data}/shop/work.json`, JSON.stringify({ ...shop, ...change }))
    old.takeOver('Booking 2')
    const before = [...old.files]
    await old.turn()
    expect([label, old.stops]).toEqual([label, ['a1', 'a2']])
    expect(old.shown).toEqual([`${goesOn("the conversation 'Booking 2'")} ${takeoverStrings.stopped('shop', ['S1-BUILD', 'S2-BUILD'])}`])
    for (const agentId of ['a1', 'a2']) await endOf(old.$, agentId)
    expect([label, [...old.files]]).toEqual([label, before])
    await old.turn()
    expect([label, old.stops.length]).toEqual([label, 2])
  }
})

test("an agent's next change of a file finds the folder taken too: it is refused, and the agents stop", async () => {
  const old = await holding({ files: agentFiles(), listed: bothRun() })
  const change = () => claimPath(old.$, old.scope, { tool: 'Edit', agentId: 'a1', path: '/shop/a.txt', isWrite: true })
  // Where the file is gone nobody has gone on with the work.
  old.files.delete(heldPath)
  expect([await change(), old.stops]).toEqual([null, []])
  old.takeOver('Booking 2')
  const refused = { reason: takeoverStrings.noEdit, instead: null, isPassable: false }
  expect([await change(), old.stops, old.shown.length]).toEqual([refused, ['a1', 'a2'], 1])
  // One that did not stop is refused again, and nothing is said twice.
  expect([await change(), old.shown.length]).toEqual([refused, 1])
})

test("an agent's report finds the folder taken too: it is refused with what to do, and the agents stop", async () => {
  const old = await holding({ files: agentFiles(), listed: bothRun() })
  old.takeOver('Booking 2')
  const lists = { done: [], requirements: [], findings: [], questions: [], notVerified: [], wrongInBrief: [], besides: [] }
  const input = { status: 'done', summary: 'It counts.', ...lists, notTested: [], riskiestLine: 'a.ts :: count' }
  const call = { operation: 'report', input, caller: 'agent', agentId: 'a1', origin: null } as const
  const { text, exitCode } = await answerCall(old.$, makeRegistry(old.$), call, run)
  expect([text, exitCode]).toEqual([expect.stringContaining(takeoverStrings.noEdit), 1])
  expect([old.stops, old.shown.length]).toEqual([['a1', 'a2'], 1])
  expect([...old.files.keys()].filter((path) => path.includes('/reports/'))).toEqual([])
})

test('the person and the model read once which agents of which work orchestra stopped, and that their work is kept', async () => {
  const old = await holding({ files: agentFiles(), listed: bothRun() })
  old.takeOver('Till', 'till')
  await old.turn()
  const done = takeoverStrings.stopped('shop', ['S1-BUILD', 'S2-BUILD'])
  expect(done).toContain('S1-BUILD and S2-BUILD. Nothing they wrote is deleted.')
  const sentence = `${goesOn("the conversation 'Till'")} ${done}`
  expect([old.shown, old.toModel]).toEqual([[sentence], [takeoverStrings.forModel(sentence)]])
  await old.turn()
  expect([old.shown.length, old.toModel.length]).toEqual([1, 1])
})

test('a typed start that still counts and a plain chat stop nobody', async () => {
  const starting = await holding({ files: agentFiles(), listed: bothRun() })
  starting.takeOver('Booking 2')
  await noteStart(starting.$, 'start')
  await starting.turn()
  expect([starting.stops, starting.shown]).toEqual([[], []])

  const plain = await started({ conversation: 'me', files: agentFiles(), listed: bothRun() })
  plain.takeOver('Booking 2')
  await plain.turn()
  expect([plain.stops, plain.shown]).toEqual([[], []])
})

// A conversation taken up again in a new process, whose state is empty

const statesIn = ({ files }: Pick<Conversation, 'files'>): unknown[] =>
  ['S1-BUILD', 'S2-BUILD'].map((name) => {
    const record = JSON.parse(files.get(`${data}/shop/agents/${name}.json`) ?? 'null') as { state: string } | null
    return record?.state
  })

test('a conversation taken up in a new process sets its agents to stopped, as none of the old one runs', async () => {
  const before = await holding({ files: agentFiles(), listed: bothRun() })
  expect(statesIn(before)).toEqual(['running', 'running'])
  const old = await started({ files: before.files })
  await findHeldWork(old.$, old.scope)
  expect(statesIn(old)).toEqual(['stopped', 'stopped'])
  expect(old.shown).toEqual([])
})

// A reload of the mod
//
// A test cannot load the mod a second time. But what a module keeps in a variable is shared by all the conversations
// here, so a value that stands in the state is known where that state is, and unknown where only the files are the same.

type Conversation = Awaited<ReturnType<typeof started>>

test('what a conversation knows outlives a reload of the mod', async () => {
  const old = await holding()
  const passOnce = [['passOnce', 'the person agreed']] as const
  const me = await started({ conversation: 'me', files: old.files, state: passOnce, answers: [holderStrings.goOnHere] })
  const typedCall = ({ scope }: Conversation): Call => ({
    ...scope,
    input: {},
    caller: 'coordinator',
    agentId: null,
    origin: null,
    isTyped: true,
    notes: [],
  })
  const error = new Error('planted')
  const place = { event: 'turn.start', operation: null, tool: null, agentId: null }
  await setOffered(me.$, true)
  await noteStart(me.$, 'start')
  expect((await settleFolder(me.$, typedCall(me), { kind: 'new' })).kind).toBe('free')
  expect((await recordFault(me.$, me.scope, error, place)).isFirst).toBe(true)

  const ask = () => Promise.resolve({ reason: 'No.', instead: null, isPassable: true })
  const registry = { operations: [planted], holds: [{ name: 'planted', ask }] }
  const incoming = { operation: 'planted', input: {}, caller: 'coordinator', agentId: null, origin: null } as const
  const knows = async (after: Conversation) => ({
    offer: await isOffered(after.$),
    start: await countsAsTyped(after.$, null, 'open'),
    yes: (await settleFolder(after.$, typedCall(after), { kind: 'new' })).kind === 'free',
    fault: !(await recordFault(after.$, after.scope, error, place)).isFirst,
    pass: (await answerCall(after.$, registry, incoming, run)).exitCode === 0,
  })
  const { files, state } = me
  expect(await knows(await started({ conversation: 'me', files, state }))).toEqual({
    offer: true,
    start: true,
    yes: true,
    fault: true,
    pass: true,
  })
  // With the same files and nothing in its state a conversation knows none of it.
  expect(await knows(await started({ conversation: 'me', files }))).toEqual({
    offer: false,
    start: false,
    yes: false,
    fault: false,
    pass: false,
  })
})

// Another work in the same folder, from the typed words to the new work

/** The person types `/orchestra:start`, and the turn it stands for begins. */
async function typeStart(one: Conversation): Promise<void> {
  const presentation = { isFullscreen: false, columns: 80 }
  const command = {
    command: 'orchestra:start',
    args: 'Add a till',
    origin: { kind: 'composer' },
    presentation,
  } as const
  await answerCommand(one.$, command, run)
  await one.turn()
}

/** A tool the coordinator calls. */
const tool = ({ $ }: Conversation, operation: string, input: JsonObject) =>
  answerCall($, makeRegistry($), { operation, input, caller: 'coordinator', agentId: null, origin: null }, run)

const begin = (one: Conversation) => tool(one, 'begin', { new: true })
const openTill = (one: Conversation) => tool(one, 'open', { work: 'till', kind: 'research', request: ['Add a till.'] })
const heldIn = ({ files }: Conversation): unknown => JSON.parse(files.get(heldPath) ?? 'null')
const ofShop = ({ files }: Conversation) => [...files].filter(([path]) => path.startsWith(`${data}/shop/`))

test('beside a work going on, begin asks, open takes the yes, and the first conversation steps back', async () => {
  const old = await holding()
  const me = await started({ conversation: 'me', files: old.files, minutesLater: 1, answers: [holderStrings.goOnHere] })
  const before = [...me.files]
  await typeStart(me)
  const begun = await begin(me)
  expect(begun.exitCode).toBe(0)
  expect(me.asked.length).toBe(1)
  expect([...me.files]).toEqual(before)

  await me.turn()
  expect((await openTill(me)).exitCode).toBe(0)
  expect(me.asked.length).toBe(1)
  expect(heldIn(me)).toMatchObject({ conversation: 'me', work: 'till' })

  const first = await started({ files: me.files, state: old.state, minutesLater: 1 })
  await first.turn()
  expect(first.shown).toEqual([goesOn('another conversation')])
  expect(ofShop(first)).toEqual(ofShop(old))
})
