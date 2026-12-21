// Two conversations in one folder: 'old', whose `$` these tests hold, has worked on the work 'shop', and 'new' takes over.
import type { AgentReportInput, AgentReportResult, EngineInterface } from 'claude-code'
import { expect, test } from 'claude-code/testing'
import { keyOf } from '../mod/core/paths.ts'
import type { Work } from '../mod/core/records.ts'
import { timeAt } from '../mod/core/time.ts'
import type { Call, JsonObject, Operation } from '../mod/core/types.ts'
import { answerCommand } from '../mod/events/command.ts'
import { answerReport } from '../mod/events/end.ts'
import { stepBack } from '../mod/events/holder.ts'
import { isOffered, setOffered } from '../mod/events/offer.ts'
import { findHeldWork, makeScope } from '../mod/events/session.ts'
import { beginTurn, takePrompt } from '../mod/events/turn.ts'
import { recordFault } from '../mod/io/fault.ts'
import { countsAsTyped, look, noteEnd, noteStart, settleFolder, takeFolder } from '../mod/io/holder.ts'
import { logLine } from '../mod/io/log.ts'
import { answerCall, type Run } from '../mod/ops/do.ts'
import { makeRegistry } from '../mod/ops/registry.ts'
import { holderStrings } from '../mod/text/holder.ts'
import { takeoverStrings } from '../mod/text/takeover.ts'
import { workTexts } from '../mod/text/work.ts'
import { makeEngine } from './engine.ts'

const now = Date.UTC(2026, 0, 2, 3, 4, 5)
const data = '/home/ada/.local/share/orchestra'
const heldPath = `${data}/held/${await keyOf('/shop')}.json`
const logPath = `${data}/shop/log/0001.jsonl`
const start = timeAt(now - 3_600_000)

const shop: Work = {
  format: 1,
  name: 'shop',
  kind: 'build',
  workspace: '/shop',
  remote: null,
  capabilities: { git: null, remote: null, publish: null, browser: null, gh: null },
  pluginVersion: '1.0.0',
  createdAt: start,
  confirmed: start,
  sentOn: null,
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
      way: 'full',
      wayReason: null,
      changedLinesAtOpen: null,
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
  /** The agents Claude Code lists, of which `TaskStop` ends each but those `refusing` names. */
  readonly listed?: { id: string; status: string }[]
  readonly refusing?: readonly string[]
}

/** A conversation in the folder, with the files and the state it finds there. `stops` holds each id it stopped. */
async function started({
  conversation = 'old',
  files = [],
  state = [],
  answers = [],
  minutesLater = 0,
  listed = [],
  refusing = [],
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
        if (refusing.includes(input.task_id)) return Promise.resolve({ deny: 'No task of that id.' })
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
    await takePrompt($, run)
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

/** Asks what the hook on an edit of the coordinator's asks, and refuses the edit with the sentence. */
const edit = async ({ $, scope }: Awaited<ReturnType<typeof holding>>): Promise<string> =>
  (await stepBack($, scope)) ?? 'edited'

const goesOn = (where: string): string =>
  `This work goes on in ${where}, so orchestra writes nothing into it from here any more. Type /orchestra:start to go on here.`
const another = (where: string): string =>
  `Another piece of work goes on in this folder now, in ${where}. This one stays as it is. Type /orchestra:start to go on here.`

test('a replaced conversation says once where the work goes on, and which work has the folder', async () => {
  const cases: [title: string | null, work: string, sentence: string][] = [
    ['Booking 2', 'shop', goesOn("'Booking 2'")],
    [null, 'shop', goesOn('another conversation')],
    ['Till', 'till', another("'Till'")],
    [null, 'till', another('another conversation')],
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
  await takePrompt(old.$, run)
  expect([old.shown, old.toModel.length, await isOffered(old.$)]).toEqual([[goesOn("'Booking 2'")], 1, false])
  await beginTurn(old.$, { text: 'go on', turnId: 'its-turn' }, run)
  expect([old.shown.length, old.toModel.length]).toEqual([1, 1])
})

test('a turn whose prompt orchestra itself sent, which no hook of its own hears, is told at its start', async () => {
  const old = await holding()
  old.takeOver('Booking 2')
  await beginTurn(old.$, { text: 'The orchestra plugin sent a message', turnId: 'of-a-timer' }, run)
  expect(old.shown).toEqual([goesOn("'Booking 2'")])
})

test('a start that a holder typed counts no more once its begin ran, and does not bring the folder back', async () => {
  const old = await holding()
  await noteStart(old.$, 'start')
  await old.turn()
  expect((await tool(old, 'begin', {})).exitCode).toBe(0)
  await old.turn()
  old.takeOver('Booking 2')
  await old.turn()
  expect(old.shown).toEqual([goesOn("'Booking 2'")])
  const before = [...old.files]
  expect((await tool(old, 'override', { reason: 'why' })).exitCode).toBe(1)
  expect([...old.files]).toEqual(before)
})

test('from the sentence on it is a plain chat: no tools, not a word more, and its edits pass', async () => {
  const old = await holding()
  expect(await isOffered(old.$)).toBe(true)
  old.takeOver('Booking 2')
  await old.turn()
  expect(await isOffered(old.$)).toBe(false)
  expect(old.toModel[0]).toContain('tools are being taken out')
  await old.turn()
  expect(await edit(old)).toBe('edited')
  old.takeOver('Booking 3', 'shop', 'third')
  await old.turn()
  expect([old.shown.length, old.toModel.length]).toEqual([1, 1])
})

test('an edit under way at the takeover is refused with the sentence, and the next one passes', async () => {
  const old = await holding()
  expect(await edit(old)).toBe('edited')
  old.takeOver('Booking 2')
  expect(await edit(old)).toBe(goesOn("'Booking 2'"))
  expect(await edit(old)).toBe('edited')
  expect(old.shown).toEqual([goesOn("'Booking 2'")])
})

test('an answer the person had just given is named as not recorded', async () => {
  const old = await holding()
  old.takeOver('Booking 2')
  expect(await stepBack(old.$, old.scope, true)).toBe(`${goesOn("'Booking 2'")} Your answer was not recorded.`)
})

test('a conversation whose work has ended or is gone says nothing, and its tools are withdrawn', async () => {
  for (const record of [JSON.stringify({ ...shop, end: { at: start, how: 'done' } }), null]) {
    const old = await holding()
    if (record === null) old.files.delete(`${data}/shop/work.json`)
    else old.files.set(`${data}/shop/work.json`, record)
    old.takeOver('Till', 'till')
    await old.turn()
    expect(await edit(old)).toBe('edited')
    expect([old.shown, old.toModel]).toEqual([[], []])
    expect(await isOffered(old.$)).toBe(false)
  }
})

test('from the takeover on no file changes, and the log gets no line of the replaced conversation', async () => {
  const old = await holding()
  expect(old.files.get(logPath)).toContain('"conversation":"old"')
  old.takeOver('Booking 2')
  const before = [...old.files]
  const steps = old.steps.length
  await old.turn()
  await logLine(old.$, old.scope, 'configured', {})
  await old.turn()
  expect([...old.files]).toEqual(before)
  expect(old.steps.length).toBe(steps)
})

test('nothing is said where the file of the folder cannot be read or names nobody, and later it is', async () => {
  const old = await holding()
  old.files.set(heldPath, '{')
  await old.turn()
  old.files.delete(heldPath)
  await old.turn()
  expect([old.shown, await isOffered(old.$)]).toEqual([[], true])
  old.takeOver('Booking 2')
  await old.turn()
  expect(old.shown).toEqual([goesOn("'Booking 2'")])
})

test('a typed start that still counts is told nothing', async () => {
  const starting = await holding()
  starting.takeOver('Booking 2')
  await noteStart(starting.$, 'start')
  await starting.turn()
  await starting.turn()
  expect([starting.shown, await isOffered(starting.$)]).toEqual([[], true])
})

test('a page typed after the sentence has the tools, in its turn and in later ones', async () => {
  const old = await holding()
  old.takeOver('Booking 2')
  await old.turn()
  await setOffered(old.$, true)
  await noteStart(old.$, 'setup')
  await old.turn()
  await old.turn()
  expect(await isOffered(old.$)).toBe(true)
})

test('a conversation that took the folder back is told again when it is replaced again', async () => {
  const old = await holding()
  old.takeOver('Booking 2')
  await old.turn()
  await takeFolder(old.$, old.scope, 'shop')
  await old.turn()
  expect(old.shown.length).toBe(1)
  old.takeOver('Booking 2')
  await old.turn()
  expect(old.shown.length).toBe(2)
})

test("an agent's turn and a plain chat are told nothing", async () => {
  const old = await holding()
  old.takeOver('Booking 2')
  await beginTurn(old.$, { text: 'go on', turnId: 'of-an-agent', agentId: 'a0000000000000001' }, run)
  expect(old.shown).toEqual([])
  // What the look at a real start leaves in a plain chat.
  old.state.clear()
  old.state.set('heldWork', null)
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
  return answerReport($, e, { ...run, goOn }, [])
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
    for (const agentId of ['a1', 'a2']) await endOf(old.$, agentId)
    expect([label, [...old.files]]).toEqual([label, before])
    // Known in its memory alone, for a list that no longer names them.
    for (const agentId of ['a1', 'a2']) {
      expect([label, agentId, old.state.get(`startedAgents#${agentId}`)]).toEqual([label, agentId, false])
    }
    await old.turn()
    expect([label, old.stops.length]).toEqual([label, 2])
  }
})

test('the person and the model read once which agents of which work orchestra stopped, and that their work is kept', async () => {
  const old = await holding({ files: agentFiles(), listed: bothRun() })
  old.takeOver('Till', 'till')
  await old.turn()
  const done =
    "Orchestra stopped the agents of 'shop' that were at work from here: S1-BUILD and S2-BUILD. Nothing they wrote is deleted."
  expect(takeoverStrings.stopped('shop', ['S1-BUILD', 'S2-BUILD'])).toBe(done)
  expect(takeoverStrings.stopped('shop', ['S1-BUILD'])).toBe(
    "Orchestra stopped the agent of 'shop' that was at work from here: S1-BUILD. Nothing it wrote is deleted.",
  )
  const sentence = `${another("'Till'")} ${done}`
  expect([old.shown, old.toModel]).toEqual([[sentence], [takeoverStrings.forModel(sentence)]])
  await old.turn()
  expect([old.shown.length, old.toModel.length]).toEqual([1, 1])
})

test('an agent Claude Code did not stop is named with where to stop it, also where the work has ended', async () => {
  const old = await holding({ files: agentFiles(), listed: bothRun(), refusing: ['a2'] })
  old.takeOver('Booking 2')
  await old.turn()
  const left = takeoverStrings.unstopped('shop', ['S2-BUILD'])
  expect(left).toBe(
    "Orchestra could not stop this agent of 'shop', which may still be at work: S2-BUILD. Stop it from Claude Code's list of background tasks.",
  )
  expect(old.shown).toEqual([`${goesOn("'Booking 2'")} ${takeoverStrings.stopped('shop', ['S1-BUILD'])} ${left}`])

  const ended = await holding({ files: agentFiles(), listed: bothRun(), refusing: ['a1', 'a2'] })
  ended.files.set(`${data}/shop/work.json`, JSON.stringify({ ...shop, end: { at: start, how: 'done' } }))
  ended.takeOver('Booking 2')
  await ended.turn()
  const both = takeoverStrings.unstopped('shop', ['S1-BUILD', 'S2-BUILD'])
  expect(both).toBe(
    "Orchestra could not stop these agents of 'shop', which may still be at work: S1-BUILD and S2-BUILD. Stop them from Claude Code's list of background tasks.",
  )
  const said = `Another conversation has taken this folder. ${both}`
  expect([ended.shown, ended.toModel]).toEqual([[said], [takeoverStrings.forModel(said)]])
})

test('an index that cannot be read is named, since its agent was not stopped', async () => {
  const index = `${data}/started/a2.json`
  const old = await holding({ files: agentFiles(), listed: bothRun() })
  old.files.set(index, '{')
  old.takeOver('Booking 2')
  await old.turn()
  const unread = takeoverStrings.unread(index)
  expect(unread).toBe(
    `Orchestra could not read ${index}, so it did not stop the agent it names, which may still be at work: look for it in Claude Code's list of background tasks.`,
  )
  expect(old.stops).toEqual(['a1'])
  expect(old.shown).toEqual([`${goesOn("'Booking 2'")} ${takeoverStrings.stopped('shop', ['S1-BUILD'])} ${unread}`])
})

test('a typed start that still counts and a plain chat stop nobody', async () => {
  const starting = await holding({ files: agentFiles(), listed: bothRun() })
  starting.takeOver('Booking 2')
  await noteStart(starting.$, 'start')
  await starting.turn()
  expect(starting.stops).toEqual([])

  const plain = await started({ conversation: 'me', files: agentFiles(), listed: bothRun() })
  plain.takeOver('Booking 2')
  plain.state.set('heldWork', null)
  await plain.turn()
  expect([plain.stops, plain.shown]).toEqual([[], []])
})

// A conversation that `/resume` took up again: its state is empty, and no `session.start` was raised

/** The conversation 'old' taken up again, and how often its data root was listed since. */
async function resumed(files: Iterable<readonly [string, string]>) {
  const old = await started({ files })
  const listed: string[] = []
  const list = (path: string) => {
    if (path === data) listed.push(path)
    return old.$.fs.list(path)
  }
  const $ = { ...old.$, fs: { ...old.$.fs, list } } as unknown as EngineInterface
  let turns = 0
  const turn = async () => {
    await takePrompt($, run)
    await beginTurn($, { text: 'go on', turnId: `again-${String((turns += 1))}` }, run)
  }
  return { ...old, $, listed, turn }
}

test('a conversation taken up again has its tools from its first turn, and looks for its work once', async () => {
  const old = await resumed((await holding()).files)
  expect(await isOffered(old.$)).toBe(false)
  // Before the turn, since its first request does not wait for `turn.start`.
  await takePrompt(old.$, run)
  expect([await isOffered(old.$), old.state.get('heldWork')]).toEqual([true, 'shop'])
  await old.turn()
  expect([old.listed.length, old.shown]).toEqual([1, []])
})

test('a conversation taken up again hears at its first turn that it was replaced', async () => {
  const before = await holding()
  before.takeOver('Booking 2')
  const old = await resumed(before.files)
  await old.turn()
  expect(old.shown).toEqual([goesOn("'Booking 2'")])
  expect(await isOffered(old.$)).toBe(false)
})

const statesIn = ({ files }: Pick<Conversation, 'files'>): unknown[] =>
  ['S1-BUILD', 'S2-BUILD'].map((name) => {
    const record = JSON.parse(files.get(`${data}/shop/agents/${name}.json`) ?? 'null') as { state: string } | null
    return record?.state
  })

test('a conversation taken up in a new process sets its agents to stopped, as none of the old one runs', async () => {
  const before = await holding({ files: agentFiles(), listed: bothRun() })
  expect(statesIn(before)).toEqual(['running', 'running'])
  const old = await resumed(before.files)
  await old.turn()
  expect(statesIn(old)).toEqual(['stopped', 'stopped'])
  expect(old.shown).toEqual([])
})

test('after a clear, the conversation that goes on leaves an agent the list names as at work', async () => {
  const { files } = await holding({ files: agentFiles(), listed: bothRun() })
  noteEnd('old', 'clear')
  const listed = [
    { id: 'a1', status: 'running' },
    { id: 'a2', status: 'completed' },
  ]
  const me = await started({ conversation: 'me', files, listed })
  const taken = await takeFolder(me.$, me.scope, 'shop')
  // What the clear left is forgotten before anything is asserted, so that no later test meets it.
  noteEnd('old', 'other')
  expect(taken).toEqual({ kind: 'written' })
  expect(statesIn(me)).toEqual(['running', 'stopped'])
})

test('a command typed before any turn finds the work as well, and the turn after it does not look again', async () => {
  const old = await resumed((await holding()).files)
  const incoming = { operation: 'planted', input: {}, caller: 'person', agentId: null, origin: 'composer' } as const
  expect((await answerCall(old.$, { operations: [planted], holds: [] }, incoming, run)).exitCode).toBe(0)
  expect([await isOffered(old.$), old.state.get('heldWork')]).toEqual([true, 'shop'])
  await old.turn()
  expect(old.listed.length).toBe(1)
})

test('a plain chat looks once where nothing has looked, and never after a real start', async () => {
  const files = {
    [heldPath]: JSON.stringify({ conversation: 'new', title: null, work: 'shop' }),
    [`${data}/shop/work.json`]: JSON.stringify(shop),
  }
  const plain = await resumed(Object.entries(files))
  await plain.turn()
  await plain.turn()
  expect([plain.listed.length, plain.state.get('heldWork'), await isOffered(plain.$)]).toEqual([1, null, false])

  const begun = await resumed(Object.entries(files))
  await findHeldWork(begun.$, begun.scope)
  begun.listed.length = 0
  const nothing = () => Promise.reject(new Error('a plain chat reads no file'))
  const closed = { ...begun.$, fs: { read: nothing, list: nothing, stat: nothing, exists: nothing } }
  await takePrompt(closed as unknown as EngineInterface, run)
  await beginTurn(closed as unknown as EngineInterface, { text: 'hello', turnId: 'first' }, run)
  expect(begun.listed).toEqual([])
})

/** The conversation 'old' taken up again, where one file gives this answer until `open` is called. */
async function resumedShut(
  files: Iterable<readonly [string, string]>,
  answer: ($: EngineInterface) => Promise<string>,
  shut = `${data}/shop/work.json`,
) {
  const old = await resumed(files)
  let isShut = true
  const read = (path: string) => (isShut && path === shut ? answer(old.$) : old.$.fs.read(path))
  const $ = { ...old.$, fs: { ...old.$.fs, read } } as unknown as EngineInterface
  const turn = (turnId: string) => beginTurn($, { text: 'go on', turnId }, run)
  return { ...old, $, turn, open: () => (isShut = false) }
}

test('where another program holds the record of the work, the next turn looks again', async () => {
  const refused = () => Promise.reject(new Error('$.fs.read(work.json) failed: EBUSY'))
  const own = await holding()
  const named = await resumedShut(own.files, refused)
  own.takeOver('Booking 2')
  const replaced = await resumedShut(own.files, refused)
  for (const old of [named, replaced]) {
    await old.turn('one')
    expect([old.shown, old.state.get('heldWork')]).toEqual([[], undefined])
    old.open()
    await old.turn('two')
    expect(old.state.get('heldWork')).toBe('shop')
  }
  expect([await isOffered(named.$), named.shown]).toEqual([true, []])
  expect([await isOffered(replaced.$), replaced.shown]).toEqual([false, [goesOn("'Booking 2'")]])

  const { files } = await holding()
  files.set(`${data}/cafe/work.json`, JSON.stringify({ ...shop, name: 'cafe' }))
  const besideIt = await resumedShut(files, refused, `${data}/cafe/work.json`)
  await besideIt.turn('one')
  expect([besideIt.state.get('heldWork'), await isOffered(besideIt.$)]).toEqual(['shop', true])
})

test('where another program holds the file that names who works here, the next turn looks again', async () => {
  const refused = () => Promise.reject(new Error('$.fs.read(held.json) failed: EBUSY'))
  const old = await resumedShut((await holding()).files, refused, heldPath)
  await old.turn('one')
  expect([old.shown, old.state.get('heldWork')]).toEqual([[], undefined])
  old.open()
  await old.turn('two')
  expect([old.state.get('heldWork'), await isOffered(old.$)]).toEqual(['shop', true])
})

test('a record that does not come back costs its 20 seconds at one turn alone', async () => {
  const files = {
    [heldPath]: JSON.stringify({ conversation: 'new', title: null, work: 'shop' }),
    [`${data}/shop/work.json`]: JSON.stringify(shop),
  }
  const plain = await resumedShut(Object.entries(files), async ({ clock }) => {
    await clock.sleep(20_000)
    return new Promise(() => undefined)
  })
  await plain.turn('one')
  await plain.turn('two')
  expect([plain.listed.length, plain.state.get('heldWork')]).toEqual([1, null])
})

// A reload of the mod
//
// A test cannot load the mod a second time. But what a module keeps in a variable is shared by all the conversations
// here, so a value that stands in the state is known where that state is, and unknown where only the files are the same.

type Conversation = Awaited<ReturnType<typeof started>>

/** What `knows` answers after a reload, and then in a conversation that has the files and nothing in its state. */
async function afterReload(before: Conversation, knows: (after: Conversation) => Promise<boolean>): Promise<boolean[]> {
  const { files, state } = before
  return [
    await knows(await started({ conversation: 'me', files, state })),
    await knows(await started({ conversation: 'me', files })),
  ]
}

const typedCall = ({ scope }: Conversation): Call => ({
  ...scope,
  input: {},
  caller: 'coordinator',
  agentId: null,
  origin: null,
  isTyped: true,
  notes: [],
})

test('the offer of the tools and a typed start outlive a reload', async () => {
  const me = await started({ conversation: 'me' })
  await setOffered(me.$, true)
  await noteStart(me.$, 'start')
  expect(await afterReload(me, ({ $ }) => isOffered($))).toEqual([true, false])
  expect(await afterReload(me, ({ $ }) => countsAsTyped($, null, 'open'))).toEqual([true, false])
})

test('the yes to going on beside another conversation outlives a reload', async () => {
  const old = await holding()
  const me = await started({ conversation: 'me', files: old.files, answers: [holderStrings.goOnHere] })
  expect((await settleFolder(me.$, typedCall(me), { kind: 'new' })).kind).toBe('free')
  expect(me.asked.length).toBe(1)
  const isFree = async (after: Conversation) =>
    (await settleFolder(after.$, typedCall(after), { kind: 'new' })).kind === 'free' && after.asked.length === 0
  expect(await afterReload(me, isFree)).toEqual([true, false])
})

test('the one refusal that may be passed outlives a reload', async () => {
  const me = await started({ conversation: 'me', state: [['passOnce', 'the person agreed']] })
  const ask = () => Promise.resolve({ reason: 'No.', instead: null, isPassable: true })
  const registry = { operations: [planted], holds: [{ name: 'planted', ask }] }
  const incoming = { operation: 'planted', input: {}, caller: 'coordinator', agentId: null, origin: null } as const
  const passes = async ({ $ }: Conversation) => (await answerCall($, registry, incoming, run)).exitCode === 0
  expect(await afterReload(me, passes)).toEqual([true, false])
})

test('a fault the person was told of is not told again after a reload', async () => {
  const me = await started({ conversation: 'me' })
  const error = new Error('planted')
  const place = { event: 'turn.start', operation: null, tool: null, agentId: null, payload: null }
  expect((await recordFault(me.$, me.scope, error, place)).isFirst).toBe(true)
  const isKnown = async ({ $, scope }: Conversation) => !(await recordFault($, scope, error, place)).isFirst
  expect(await afterReload(me, isKnown)).toEqual([true, false])
})

test('after a reload the folder is still held, and the next line joins those before it', async () => {
  const { files, state } = await holding()
  const after = await started({ files, state })
  expect((await look(after.$, after.scope)).kind).toBe('holds')
  await logLine(after.$, after.scope, 'configured', {})
  expect([...after.files.keys()].filter((path) => path.includes('/log/'))).toEqual([logPath])
  expect(after.files.get(logPath)?.trim().split('\n').length).toBe(2)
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
const fiveWeeks = 5 * 7 * 24 * 60

test('beside a work going on, begin asks, open takes the yes, and the first conversation steps back', async () => {
  const old = await holding()
  const me = await started({ conversation: 'me', files: old.files, minutesLater: 1, answers: [holderStrings.goOnHere] })
  const before = [...me.files]
  await typeStart(me)
  const begun = await begin(me)
  expect(begun.exitCode).toBe(0)
  expect(begun.text).toEndWith(workTexts.newWork)
  expect(me.asked.length).toBe(1)
  expect([...me.files]).toEqual(before)

  await me.turn()
  expect((await openTill(me)).exitCode).toBe(0)
  expect(me.asked.length).toBe(1)
  expect(heldIn(me)).toMatchObject({ conversation: 'me', work: 'till' })

  const first = await started({ files: me.files, state: old.state, minutesLater: 1 })
  await first.turn()
  expect(first.shown).toEqual([another('another conversation')])
  expect(ofShop(first)).toEqual(ofShop(old))
})

test('beside a work left for five weeks, begin and an open in the next turn run without a question', async () => {
  const { files } = await holding()
  const me = await started({ conversation: 'me', files, minutesLater: fiveWeeks })
  const before = [...me.files]
  const shopBefore = ofShop(me)
  await typeStart(me)
  expect((await begin(me)).exitCode).toBe(0)
  expect([...me.files]).toEqual(before)
  await me.turn()
  expect((await openTill(me)).exitCode).toBe(0)
  expect(me.asked).toEqual([])
  expect(heldIn(me)).toMatchObject({ conversation: 'me', work: 'till' })
  expect(ofShop(me)).toEqual(shopBefore)
})

test('a conversation that was replaced begins another work the same way and is told nothing', async () => {
  const old = await holding()
  old.takeOver('Booking 2')
  const back = await started({ files: old.files, state: old.state, minutesLater: fiveWeeks })
  await typeStart(back)
  expect((await begin(back)).exitCode).toBe(0)
  await back.turn()
  expect((await openTill(back)).exitCode).toBe(0)
  expect([back.shown, back.asked]).toEqual([[], []])
  expect(heldIn(back)).toMatchObject({ conversation: 'old', work: 'till' })
})

test('where several works wait, the one named in the next turn is gone on with without a question', async () => {
  const { files } = await holding()
  files.set(`${data}/cafe/work.json`, JSON.stringify({ ...shop, name: 'cafe' }))
  const me = await started({ conversation: 'me', files, minutesLater: fiveWeeks })
  await typeStart(me)
  expect((await tool(me, 'begin', {})).text).toContain(workTexts.severalWait)
  expect(heldIn(me)).toMatchObject({ conversation: 'old' })
  await me.turn()
  expect((await tool(me, 'begin', { work: 'cafe' })).exitCode).toBe(0)
  expect(me.asked).toEqual([])
  expect(heldIn(me)).toMatchObject({ conversation: 'me', work: 'cafe' })
})

test('after a no, open in the next turn changes nothing, and a typed start leads to the question again', async () => {
  const { files } = await holding()
  const answers = [holderStrings.leaveIt, holderStrings.goOnHere]
  const me = await started({ conversation: 'me', files, minutesLater: 1, answers })
  const before = [...me.files]
  await typeStart(me)
  expect((await begin(me)).exitCode).toBe(1)
  await me.turn()
  expect((await openTill(me)).exitCode).toBe(1)
  expect([...me.files]).toEqual(before)
  expect(me.asked.length).toBe(1)
  await typeStart(me)
  expect((await begin(me)).exitCode).toBe(0)
  expect(me.asked.length).toBe(2)
})

test('open without a yes asks by itself where the other conversation has begun to work since', async () => {
  const { files } = await holding()
  const me = await started({ conversation: 'me', files, minutesLater: fiveWeeks, answers: [holderStrings.goOnHere] })
  await typeStart(me)
  await begin(me)
  expect(me.asked).toEqual([])
  const at = timeAt(now + fiveWeeks * 60_000)
  const line = JSON.stringify({ at, kind: 'configured', session: 'shop-1', conversation: 'old' })
  me.files.set(logPath, `${me.files.get(logPath) ?? ''}${line}\n`)
  await me.turn()
  expect((await openTill(me)).exitCode).toBe(0)
  expect(me.asked.length).toBe(1)
})
