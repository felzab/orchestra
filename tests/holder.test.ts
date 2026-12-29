import type { EngineInterface, ProcessRunInit, PromptOrigin } from 'claude-code'
import { expect, test } from 'claude-code/testing'
import { beginTurn, goOnWith, isTypedCall, typePage } from '../mod/core/holder.ts'
import type { Session, Work } from '../mod/core/records.ts'
import { timeAt } from '../mod/core/time.ts'
import type { Call } from '../mod/core/types.ts'
import { look, noteEnd, noteStart, settleFolder, takeFolder } from '../mod/io/holder.ts'
import { writeText } from '../mod/io/store.ts'
import { holderStrings } from '../mod/text/holder.ts'
import { data, held, me, scopeOf, sessionRecord, workRecord } from './caller.ts'
import { type Engine, makeEngine, now, standIn } from './engine.ts'

const start = '2026-01-02T02:00:00+00:00'
const minutesAgo = (minutes: number): number => now - minutes * 60_000

const session = sessionRecord({ start, conversations: [{ id: 'old', title: null, since: start }] })
const shop = workRecord({ createdAt: start, sessions: [session] })

// Who typed a call

test('only the prompt and the phone count as the person, whatever else an event comes from', () => {
  const expected: Record<PromptOrigin['kind'], boolean> = {
    composer: true,
    bridge: true,
    sdk: false,
    'task-notification': false,
    'scheduled-trigger': false,
    peer: false,
    'peer-send-message': false,
    'projects-relay': false,
    channel: false,
    coordinator: false,
    observer: false,
    'observer-activity': false,
    'auto-continuation': false,
    unclassified: false,
    'slack-ping': false,
    plugin: false,
  }
  const start = typePage(null, 'start')
  for (const [kind, isTyped] of Object.entries(expected)) {
    expect([kind, isTypedCall(kind, start, 'open')]).toEqual([kind, isTyped])
  }
})

test("the model's calls count as typed two turns after a typed start, and never without one", () => {
  let typed = beginTurn(typePage(null, 'start'), 'one')
  for (const turn of ['two', 'three']) typed = typed && beginTurn(typed, turn)
  expect(isTypedCall(null, typed, 'open')).toBe(true)
  expect(isTypedCall(null, null, 'open')).toBe(false)
})

test('a typed setup counts for config, in its own turn alone', () => {
  const typed = beginTurn(typePage(null, 'setup'), 'one')
  expect(isTypedCall(null, typed, 'config')).toBe(true)
  expect(isTypedCall(null, typed, 'open')).toBe(false)
  expect(typed && beginTurn(typed, 'one')).toEqual(typed)
  expect(typed && beginTurn(typed, 'two')).toBe(null)
})

test('a typed setup does not end a start that still counts, and is noted for its own turn alone', () => {
  const start = beginTurn(typePage(null, 'start'), 'one')
  const typed = typePage(start, 'setup')
  expect(typed).toEqual({ page: 'start', turnId: null, isSetUp: true })
  expect(isTypedCall(null, typed, 'open')).toBe(true)
  const inTurn = beginTurn(typed, 'two')
  expect(inTurn).toEqual({ page: 'start', turnId: 'two', isSetUp: true })
  expect(inTurn && beginTurn(inTurn, 'three')).toEqual({ page: 'start', turnId: 'two' })
})

// What a work's record says

test('a conversation that goes on with a work joins its open session once', () => {
  const mine = { id: me, title: null, since: shop.createdAt }
  const ended: Session = { ...session, end: shop.createdAt }
  const open: Session = { ...session, number: 2, name: 'shop-2' }
  const joined = { ...open, conversations: [...open.conversations, mine] }
  expect(goOnWith({ ...shop, sessions: [ended, open] }, mine)).toEqual({ sessions: [ended, joined] })
  expect(goOnWith({ ...shop, sessions: [ended, joined] }, mine)).toBe(null)
  expect(goOnWith({ ...shop, sessions: [ended] }, mine)).toBe(null)
})

// Going on beside another conversation: a folder where 'old' is named for the work 'shop'

const workPath = `${data}/shop/work.json`
const logPath = `${data}/shop/log/0001.jsonl`
const text = (value: object): string => `${JSON.stringify(value, null, 2)}\n`

interface Beside {
  readonly title?: string | null
  readonly work?: Partial<Work>
  readonly lastLineAt?: number
  /** What Claude Code lists of the conversation 'old', which is `null` where its window is closed. */
  readonly there?: { readonly status: string; readonly name?: string } | null
  /** The helpers recorded as running. */
  readonly running?: readonly string[]
  readonly files?: Readonly<Record<string, string>>
  readonly answers?: readonly string[]
}

function beside({ title = 'Booking 2', work, lastLineAt = minutesAgo(1), running = [], files, answers, there = { status: 'busy' } }: Beside = {}) {
  const line = { at: timeAt(lastLineAt), kind: 'usage', session: 'shop-1', conversation: 'old' }
  const helpers = running.map((name) => [
    `${data}/shop/agents/${name}.json`,
    text({ name, session: 'shop-1', state: 'running', report: null }),
  ])
  const engine = makeEngine({
    now,
    conversation: me,
    files: {
      [held]: text({ conversation: 'old', title, work: 'shop' }),
      [workPath]: text({ ...shop, ...work }),
      [logPath]: `${JSON.stringify(line)}\n`,
      ...(Object.fromEntries(helpers) as Record<string, string>),
      ...files,
    },
    answers,
    listed: [{ sessionId: 'third', status: 'busy', name: 'till' }, ...(there === null ? [] : [{ sessionId: 'old', ...there }])],
  })
  /** The answers each question offered. */
  const offered: (readonly string[])[] = []
  const $ = standIn(engine.$, {
    ui: {
      ask: (question: string, options: readonly string[]) => {
        offered.push(options)
        return engine.$.ui.ask(question, options)
      },
    },
  })
  return { ...engine, $, offered }
}

/** A call as the registry makes it, whose writes into a work are barred by the look. */
function callIn($: EngineInterface, over: Partial<Call> = {}): Call {
  const call: Call = {
    input: {},
    caller: 'coordinator',
    agentId: null,
    origin: null,
    isTyped: true,
    notes: [],
    ...scopeOf(),
    patience: { msLeft: 0 },
    whatBars: async () => ((await look($, call)).kind === 'replaced' ? { kind: 'stopped' } : null),
    ...over,
  }
  return call
}
const as = (conversation: string): Partial<Call> => ({ place: scopeOf(conversation).place })

const read = (engine: Engine, path: string): unknown => JSON.parse(engine.files.get(path) ?? 'null')
const goOn = { kind: 'named', work: 'shop' } as const

test('the person is asked where the other conversation is at work or cannot be looked for, however old its last line is', async () => {
  const answers = [holderStrings.goOnHere]
  const asksIn = async ({ $, asked }: Pick<Engine, '$' | 'asked'>): Promise<boolean> => {
    expect((await settleFolder($, callIn($), goOn)).kind).toBe('free')
    return asked.length > 0
  }
  for (const [status, asks] of [['busy', true], ['waiting', true], ['idle', false], [null, false]] as const) {
    for (const minutes of [1, 80]) {
      const there = status === null ? null : { status }
      expect([status, minutes, await asksIn(beside({ there, lastLineAt: minutesAgo(minutes), answers }))]).toEqual([status, minutes, asks])
    }
  }
  const failures: readonly (readonly [string, (init?: ProcessRunInit) => Promise<unknown>])[] = [
    ['switched off', () => Promise.resolve({ exitCode: 1, stdout: '[]', stderr: '' })],
    ['no list', () => Promise.resolve({ exitCode: 0, stdout: 'Try again', stderr: '' })],
    // Claude Code ends a slow program only at a limit the call gives.
    ['slow', (init) => (init?.timeoutMs === undefined ? new Promise(() => undefined) : Promise.reject(new Error('aborted')))],
  ]
  for (const [name, fails] of failures) {
    const engine = beside({ there: null, answers })
    const $ = standIn(engine.$, { process: { run: (_argv: readonly string[], init?: ProcessRunInit) => fails(init) } })
    expect([name, await asksIn({ ...engine, $ })]).toEqual([name, true])
    expect(engine.asked[0]).toContain('Whether Claude is still at work there is not known.')
  }
})

test('beside a work gone quiet a call goes on unasked and says in one sentence what was worked on last', async () => {
  const lastLineAt = minutesAgo(6)
  const at = timeAt(lastLineAt)
  const when = `on ${at.slice(0, 10)} at ${at.slice(11, 16)}`
  const engine = beside({ lastLineAt, there: { status: 'idle' } })
  expect(await settleFolder(engine.$, callIn(engine.$), goOn)).toEqual({
    kind: 'free',
    work: 'shop',
    note: `'shop' was last worked on in the conversation 'Booking 2' ${when}. If that conversation is still open, it finishes what it is doing now and then stops.`,
  })
  expect(engine.asked).toEqual([])
  expect(engine.steps).toEqual([])

  const untitled = beside({ lastLineAt, title: null, there: null })
  expect(await settleFolder(untitled.$, callIn(untitled.$), { kind: 'new' })).toEqual({
    kind: 'free',
    work: null,
    note: `'shop' was last worked on in another conversation ${when}. If that conversation is still open, it finishes what it is doing now and then stops.`,
  })
})

test('the sentence names each helper that had not reported and whose work no other one took up', async () => {
  const reported = { name: 'C', session: 'shop-1', state: 'reported', report: 'reports/C.1.md' }
  // Sent out again after its first report.
  const again = { name: 'D', session: 'shop-1', state: 'running', report: 'reports/D.1.md' }
  const stopped = { name: 'E', session: 'shop-1', state: 'stopped', report: null }
  const successor = { ...reported, name: 'F', errand: { where: '', harm: null, further: null, succeeds: 'E' } }
  const files = Object.fromEntries([reported, again, stopped, successor].map((one) => [`${data}/shop/agents/${one.name}.json`, text(one)]))
  const { $, asked } = beside({ there: null, running: ['A', 'B'], files })
  const settled = await settleFolder($, callIn($), { kind: 'here' })
  expect(settled.kind === 'free' && settled.note).toMatch(/ These agents had not reported: A, B, D\.$/)
  expect(asked).toEqual([])
})

test('the question says what the other conversation does, by the name it is listed under, and which helpers stop', async () => {
  const question = (where: string, stands: string, stops = ''): string =>
    `'shop' was last worked on in ${where}. ${stands} If you go on here, that conversation finishes what it is doing now and then stops. Nothing it has saved is lost.${stops} Go on here?`
  const [busy, titled] = ['Claude is at work there right now.', "the conversation 'Booking 2'"]
  const cases: [Beside, string][] = [
    [{}, question(titled, busy)],
    [{ there: { status: 'busy', name: 'shop-3f' } }, question("the conversation 'shop-3f'", busy)],
    [{ title: null, there: { status: 'waiting' } }, question('another conversation', 'Claude waits there for an answer from you.')],
    [{ running: ['A', 'B'] }, question(titled, busy, ' Its agents stop too: A, B. A check they had begun is made again when that work goes on.')],
  ]
  for (const [given, expected] of cases) {
    const { $, asked, offered } = beside({ ...given, answers: [holderStrings.goOnHere] })
    expect(await settleFolder($, callIn($), goOn)).toMatchObject({ kind: 'free', work: 'shop' })
    expect([asked, offered]).toEqual([[expected], [['Go on here', 'Leave it there']]])
  }
})

test('for a new wish the first answer leaves the other conversation alone, and the question names the way to a folder of its own', async () => {
  const { $, asked, offered } = beside({ running: ['A'], answers: [holderStrings.leaveIt] })
  expect(await settleFolder($, callIn($), { kind: 'new' })).toEqual({
    kind: 'no',
    answer: `'shop' stays with the conversation 'Booking 2'. Nothing was changed. ${holderStrings.ownFolder}`,
  })
  expect(offered).toEqual([['Leave it there', 'Go on here']])
  expect(asked[0]).toEndWith(` when that work goes on. ${holderStrings.ownFolder} Go on here all the same?`)
})

test('a no and no answer change no file, and say where the work goes on', async () => {
  const there = "'shop' stays with the conversation 'Booking 2'. Nothing was changed."
  const again = 'Type /orchestra:start to be asked again.'
  const cases: [readonly string[], string][] = [
    [[holderStrings.leaveIt], there],
    [['yes, go on'], `${there} You answered: "yes, go on". ${again}`],
    [[''], there],
    [[], there],
  ]
  for (const [answers, answer] of cases) {
    const engine = beside({ answers })
    const before = [...engine.files]
    expect(await settleFolder(engine.$, callIn(engine.$), goOn)).toEqual({ kind: 'no', answer })
    expect([...engine.files]).toEqual(before)
  }
})

test('no question to the conversation that was cleared, which any other end forgets', async () => {
  const { $, asked } = beside()
  noteEnd('old', 'clear')
  const settled = await settleFolder($, callIn($), goOn)
  expect(settled).toEqual({ kind: 'free', work: 'shop', note: holderStrings.cleared('shop', timeAt(minutesAgo(1))) })
  expect(asked).toEqual([])
  const third = beside({ files: { [held]: text({ conversation: 'third', title: null, work: 'shop' }) } })
  expect((await settleFolder(third.$, callIn(third.$), goOn)).kind).toBe('no')
  noteEnd('old', 'other')
  expect((await settleFolder($, callIn($), goOn)).kind).toBe('no')
})

test('a call nobody typed is declined and changes nothing', async () => {
  const refusalOf = async (given: Beside, over: Partial<Call>): Promise<string> => {
    const engine = beside({ there: null, ...given })
    const settled = await settleFolder(engine.$, callIn(engine.$, { isTyped: false, ...over }), { kind: 'new' })
    expect(engine.steps).toEqual([])
    expect(engine.asked).toEqual([])
    return settled.kind === 'declined' ? settled.refusal.reason : settled.kind
  }
  const declined =
    "The work in this folder was last worked on in the conversation 'Booking 2'. Type /orchestra:start there or here to go on."
  expect(await refusalOf({}, {})).toBe(declined)
  expect(await refusalOf({}, { origin: 'peer' })).toBe(declined)
  expect(await refusalOf({ title: null }, {})).toMatch(
    /^The work in this folder was last worked on in another conversation\. /,
  )
  expect(await refusalOf({ work: { sessions: [{ ...session, end: shop.createdAt }] } }, {})).toBe('free')
  const unclear = /^Which conversation works in this folder is not known, /
  expect(await refusalOf({ files: { [held]: '{' } }, {})).toMatch(unclear)
})

test('a replaced conversation beside an ended session is told that the work went on, and not that it goes on', async () => {
  const sessions = [{ ...session, end: shop.createdAt }]
  const cases: [string | null, string][] = [
    ['Booking 2', "the conversation 'Booking 2'"],
    [null, 'another conversation'],
  ]
  for (const [title, where] of cases) {
    const { $, state } = beside({ title, work: { sessions } })
    state.set('heldWork', 'shop')
    const settled = await settleFolder($, callIn($, { isTyped: false }), goOn)
    expect(settled.kind === 'declined' && settled.refusal.reason).toBe(
      `This conversation gave up the folder when 'shop' went on in ${where}. Type /orchestra:start to go on here.`,
    )
  }
})

test('a damaged log costs the time alone, a damaged file of the folder names nobody, and one that a later orchestra wrote is named', async () => {
  const brokenLog = beside({ there: null, files: { [logPath]: '{"at":' } })
  const old = await settleFolder(brokenLog.$, callIn(brokenLog.$), goOn)
  expect(old.kind === 'free' && old.note).toContain("in the conversation 'Booking 2' at a time that cannot be read")
  expect(brokenLog.asked).toEqual([])

  const brokenHeld = beside({ files: { [held]: '{"conversation":' } })
  const { $ } = brokenHeld
  const unknown = await settleFolder($, callIn($), { kind: 'here' })
  expect(unknown.kind === 'declined' && unknown.refusal.reason).toStartWith(
    `Which conversation works in this folder is not known, since ${held} cannot be read: `,
  )
  expect(await settleFolder($, callIn($), goOn)).toEqual({ kind: 'free', work: 'shop', note: null })
  await takeFolder($, callIn($), 'shop')
  expect(read(brokenHeld, held)).toEqual({ conversation: me, title: null, work: 'shop' })

  const newer = beside({ files: { [workPath]: text({ ...shop, format: 2, pluginVersion: '1.4.0' }) } })
  const settled = await settleFolder(newer.$, callIn(newer.$), goOn)
  expect(settled.kind === 'declined' && settled.refusal.reason).toMatch(/^This work was written by orchestra 1\.4\.0\./)
})

test('nobody goes on with a work whose record is damaged, and a new one can begin beside it', async () => {
  for (const goal of [goOn, { kind: 'here' }] as const) {
    const { $, asked, steps } = beside({ there: null, files: { [workPath]: '{' } })
    const settled = await settleFolder($, callIn($), goal)
    expect(settled.kind === 'declined' && settled.refusal.reason).toStartWith(
      `Nobody can go on with 'shop', since ${workPath} cannot be read: `,
    )
    expect([asked, steps]).toEqual([[], []])
  }
  const { $ } = beside({ there: null, files: { [workPath]: '{' } })
  expect((await settleFolder($, callIn($), { kind: 'new' })).kind).toBe('free')
})

test('where another program holds the file that names who works here, or the record of the work, the answer names it', async () => {
  for (const path of [held, workPath]) {
    const { $, asked, steps } = beside()
    const read = (asIs: string): Promise<string> =>
      asIs === path ? Promise.reject(new Error(`${path} failed: EBUSY`)) : $.fs.read(asIs)
    const shut = standIn($, { fs: { read } })
    const settled = await settleFolder(shut, callIn(shut), goOn)
    expect(settled.kind === 'declined' && settled.refusal.reason).toMatch(`${path} cannot be read: `)
    expect([asked, steps]).toEqual([[], []])
  }
})

test('where no work stands, a call that changes the folder takes nothing', async () => {
  const { $, files } = makeEngine()
  expect(await settleFolder($, callIn($), { kind: 'here' })).toEqual({ kind: 'free', work: null, note: null })
  expect([...files]).toEqual([])
  const finished = beside({ work: { end: { at: shop.createdAt, how: 'done' } } })
  expect(await settleFolder(finished.$, callIn(finished.$), { kind: 'here' })).toEqual({
    kind: 'free',
    work: null,
    note: null,
  })
  // Nobody steps back from a finished work, so a new one begins without a word on it.
  expect(await settleFolder(finished.$, callIn(finished.$), { kind: 'new' })).toEqual({
    kind: 'free',
    work: null,
    note: null,
  })
})

test('a conversation that takes the folder is named with three keys, joins the session and has the tools', async () => {
  const engine = beside()
  const { $, state } = engine
  // What was answered for the work of an earlier start goes with a new one, and stays at a set-up.
  const kept = [{ question: 'Which colour?', options: [], recommended: null, answer: 'Red', note: null }]
  state.set('keptAnswers', kept)
  await noteStart($, 'setup')
  expect(state.get('keptAnswers')).toEqual(kept)
  await noteStart($, 'start')
  state.set('isReplaced', true)
  expect(await takeFolder($, callIn($), 'shop')).toEqual({ kind: 'written' })
  expect(read(engine, held)).toEqual({ conversation: me, title: null, work: 'shop' })
  expect(read(engine, workPath)).toEqual({
    ...shop,
    sessions: [
      { ...session, conversations: [...session.conversations, { id: me, title: null, since: timeAt(now) }] },
    ],
  })
  expect(Object.fromEntries(state)).toEqual({
    heldWork: 'shop',
    typedStart: null,
    folderYes: null,
    isReplaced: false,
    offered: true,
    keptAnswers: [],
  })
})

test('a conversation that is named already writes nothing anew, and its title stays', async () => {
  const { $, steps, state } = beside()
  await noteStart($, 'setup')
  expect(await takeFolder($, callIn($, as('old')), 'shop')).toEqual({ kind: 'written' })
  expect(steps).toEqual([])
  // A typed set-up is about no folder, so it still counts.
  expect(state.get('typedStart')).toEqual({ page: 'setup', turnId: null })
})

test('a conversation whose place was taken in the same moment is not told that it has the folder', async () => {
  const { $ } = beside()
  const whatBars = () => Promise.resolve({ kind: 'stopped' } as const)
  expect(await takeFolder($, callIn($, { whatBars }), 'shop')).toEqual({ kind: 'stopped' })
})

// The agents that died with an earlier process

const agentPath = (name: string): string => `${data}/shop/agents/${name}.json`

/**
 * Beside the work as `beside` makes it, five records of `shop-1`: A, B and C read running or dispatched, D has reported,
 * and E was sent out in an earlier session. Claude Code lists B's agent as ended and C's as at work, as after a `/clear`.
 */
function withAgents(given: Beside = {}) {
  const helper = (name: string, state: string, session = 'shop-1') =>
    [agentPath(name), text({ name, session, state, report: null, agentId: `id-${name}` })] as const
  const files = Object.fromEntries([
    helper('A', 'running'),
    helper('B', 'dispatched'),
    helper('C', 'running'),
    helper('D', 'reported'),
    helper('E', 'running', 'shop-0'),
  ])
  const engine = beside({ ...given, files: { ...files, ...given.files } })
  const listed = [
    { id: 'id-B', status: 'completed' },
    { id: 'id-C', status: 'running' },
  ]
  const $ = standIn(engine.$, { agent: { list: () => Promise.resolve(listed) } })
  const states = () =>
    ['A', 'B', 'C', 'D', 'E'].map((name) => (read(engine, agentPath(name)) as { state: string } | null)?.state)
  return { ...engine, $, states }
}

test('a conversation that takes the folder sets to stopped each agent of the session that does not run', async () => {
  const engine = withAgents({ answers: [holderStrings.goOnHere] })
  const { $, asked } = engine
  expect(await settleFolder($, callIn($), goOn)).toMatchObject({ kind: 'free', work: 'shop' })
  // The question comes before the marking, so it still names those recorded as running.
  expect(asked[0]).toContain(' A, C.')
  expect(engine.states()).toEqual(['running', 'dispatched', 'running', 'reported', 'running'])
  expect(await takeFolder($, callIn($), 'shop')).toEqual({ kind: 'written' })
  expect(engine.states()).toEqual(['stopped', 'stopped', 'running', 'reported', 'running'])
})

test('a call of the conversation named already leaves alone a record whose dispatch has no id yet', async () => {
  // The record of a dispatch of its own, between its claim and its spawn.
  const inFlight = { [agentPath('F')]: text({ name: 'F', session: 'shop-1', state: 'dispatched', report: null }) }
  const engine = withAgents({ files: inFlight })
  expect(await takeFolder(engine.$, callIn(engine.$, as('old')), 'shop')).toEqual({ kind: 'written' })
  expect(read(engine, agentPath('F'))).toMatchObject({ state: 'dispatched' })
})

test('a record another program held as the folder was taken is marked by the next call that changes the work', async () => {
  const engine = withAgents()
  engine.holdFile(agentPath('A'), 'EBUSY', 100)
  await takeFolder(engine.$, callIn(engine.$), 'shop')
  expect(engine.states()).toEqual(['running', 'stopped', 'running', 'reported', 'running'])
  engine.holdFile(agentPath('A'), 'EBUSY', 0)
  await takeFolder(engine.$, callIn(engine.$), 'shop')
  expect(engine.states()).toEqual(['stopped', 'stopped', 'running', 'reported', 'running'])
})

test('a record that cannot be written is one fault, and the folder is taken all the same', async () => {
  const engine = withAgents()
  engine.holdFile(agentPath('A'), 'EBUSY', 100)
  engine.holdFile(agentPath('B'), 'EBUSY', 100)
  expect(await takeFolder(engine.$, callIn(engine.$), 'shop')).toEqual({ kind: 'written' })
  expect(read(engine, held)).toEqual({ conversation: me, title: null, work: 'shop' })
  expect(engine.states()).toEqual(['running', 'dispatched', 'running', 'reported', 'running'])
  expect(engine.logged.filter(({ to }) => to === 'transcript')).toHaveLength(1)
})

test('a record whose agent ended between the read of the folder and the mark stays ended', async () => {
  const engine = withAgents()
  const ended = text({ name: 'A', session: 'shop-1', state: 'ended', report: null, agentId: 'id-A' })
  let isRead = false
  const read = async (path: string): Promise<string> => {
    const found = await engine.$.fs.read(path)
    // The end handler writes its state as soon as the folder's records were read.
    if (path === agentPath('A') && !isRead) {
      isRead = true
      engine.files.set(path, ended)
    }
    return found
  }
  const $ = standIn(engine.$, { fs: { read } })
  expect(await takeFolder($, callIn($), 'shop')).toEqual({ kind: 'written' })
  expect(engine.states()).toEqual(['ended', 'stopped', 'running', 'reported', 'running'])
})

test('a record that is not JSON is no fault', async () => {
  const engine = withAgents({ files: { [agentPath('F')]: '{"cut' } })
  await takeFolder(engine.$, callIn(engine.$), 'shop')
  expect([...engine.files.keys()].filter((path) => path.includes('/issues/'))).toEqual([])
  expect(engine.states()).toEqual(['stopped', 'stopped', 'running', 'reported', 'running'])
})

// The look

test('a replaced conversation writes nothing into the work until a typed start takes the folder back', async () => {
  const { $, files } = beside({ answers: [holderStrings.goOnHere] })
  const first = callIn($, as('old'))
  await takeFolder($, first, 'shop')
  expect((await look($, first)).kind).toBe('holds')
  files.set(held, text({ conversation: 'third', title: 'Till', work: 'shop' }))
  expect(await look($, first)).toEqual({
    kind: 'replaced',
    by: { conversation: 'third', title: 'Till', work: 'shop' },
  })
  const before = [...files]
  const barred: Call = {
    ...first,
    whatBars: async () => ((await look($, first)).kind === 'replaced' ? { kind: 'stopped' } : null),
  }
  expect(await writeText($, barred, `${data}/shop/request.md`, 'late')).toEqual({ kind: 'stopped' })
  expect([...files]).toEqual(before)
  expect((await settleFolder($, { ...first, isTyped: false }, goOn)).kind).toBe('declined')

  expect((await settleFolder($, first, goOn)).kind).toBe('free')
  await takeFolder($, first, 'shop')
  expect((await look($, first)).kind).toBe('holds')
})
