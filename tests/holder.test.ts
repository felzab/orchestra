import type { EngineInterface, PromptOrigin } from 'claude-code'
import { expect, test } from 'claude-code/testing'
import { beginTurn, type Facts, goOnWith, isTypedCall, judge, typePage } from '../mod/core/holder.ts'
import type { Session, Work } from '../mod/core/records.ts'
import { timeAt } from '../mod/core/time.ts'
import type { Call } from '../mod/core/types.ts'
import { countsAsTyped, look, noteEnd, noteStart, noteTurn, settleFolder, takeFolder } from '../mod/io/holder.ts'
import { writeText } from '../mod/io/store.ts'
import { holderStrings } from '../mod/text/holder.ts'
import { type Engine, makeEngine } from './engine.ts'

const now = Date.UTC(2026, 0, 2, 3, 4, 5)
const minutesAgo = (minutes: number): number => now - minutes * 60_000

const session: Session = {
  number: 1,
  name: 'shop-1',
  branch: null,
  base: null,
  conversations: [{ id: 'old', title: null, since: '2026-01-02T02:00:00+00:00' }],
  start: '2026-01-02T02:00:00+00:00',
  end: null,
  way: 'full',
  wayReason: null,
  changedLinesAtOpen: null,
  stoppedAt: null,
}
const shop: Work = {
  format: 1,
  name: 'shop',
  kind: 'build',
  workspace: '/shop',
  remote: null,
  capabilities: { git: null, remote: null, publish: null, browser: null, gh: null },
  pluginVersion: '1.0.0',
  createdAt: '2026-01-02T02:00:00+00:00',
  confirmed: '2026-01-02T02:00:00+00:00',
  sentOn: null,
  end: null,
  sessions: [session],
}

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

test('a typed setup does not end a start that still counts', () => {
  const start = beginTurn(typePage(null, 'start'), 'one')
  expect(typePage(start, 'setup')).toEqual(start)
})

// Going on beside another conversation

const atWork: Facts = {
  now,
  isTyped: true,
  hasHeld: false,
  clearedFrom: null,
  yesFor: null,
  named: 'old',
  isOpen: true,
  sentOn: null,
  lastLineAt: minutesAgo(1),
  running: [],
  isStopped: false,
  isShut: false,
}

test('the person is asked while the log is under five minutes old, with a helper at work under an hour', () => {
  expect(judge(atWork)).toBe('asks')
  expect(judge({ ...atWork, lastLineAt: minutesAgo(5) })).toBe('goesOn')
  expect(judge({ ...atWork, lastLineAt: minutesAgo(6), running: ['A'] })).toBe('asks')
  expect(judge({ ...atWork, lastLineAt: minutesAgo(60), running: ['A'] })).toBe('goesOn')
  expect(judge({ ...atWork, lastLineAt: null, running: ['A'] })).toBe('goesOn')
})

test('the person is not asked where the end is recorded, or where orchestra or they themselves moved on', () => {
  expect(judge({ ...atWork, isOpen: false })).toBe('goesOn')
  expect(judge({ ...atWork, clearedFrom: 'old' })).toBe('goesOn')
  expect(judge({ ...atWork, clearedFrom: 'another' })).toBe('asks')
  expect(judge({ ...atWork, yesFor: 'old' })).toBe('goesOn')
  expect(judge({ ...atWork, yesFor: 'another' })).toBe('asks')
  for (const reason of ['git', 'outerRepository'] as const) {
    expect(judge({ ...atWork, sentOn: { reason, at: shop.createdAt } })).toBe('goesOn')
  }
})

test('a file another program holds is no old one, where the answer rests on it', () => {
  expect(judge({ ...atWork, lastLineAt: null, isShut: true })).toBe('unknown')
  expect(judge({ ...atWork, lastLineAt: null, isShut: true, isOpen: false })).toBe('goesOn')
})

test('a call nobody typed goes on beside an ended session alone, and never in a replaced conversation', () => {
  const unasked = { ...atWork, isTyped: false }
  expect(judge(unasked)).toBe('declined')
  expect(judge({ ...unasked, lastLineAt: minutesAgo(50_000) })).toBe('declined')
  expect(judge({ ...unasked, isOpen: false })).toBe('goesOn')
  expect(judge({ ...unasked, isOpen: false, hasHeld: true })).toBe('declined')
})

test('a conversation that goes on with a work joins its open session once, and what sent the person on is over', () => {
  const me = { id: 'me', title: null, since: shop.createdAt }
  const ended: Session = { ...session, end: shop.createdAt }
  const open: Session = { ...session, number: 2, name: 'shop-2' }
  const joined = { ...open, conversations: [...open.conversations, me] }
  const sentOn = { reason: 'git', at: shop.createdAt } as const

  expect(goOnWith({ ...shop, sentOn, sessions: [ended, open] }, me, false)).toEqual({
    sentOn: null,
    sessions: [ended, joined],
  })
  expect(goOnWith({ ...shop, sessions: [ended, joined] }, me, false)).toBe(null)
  expect(goOnWith({ ...shop, sentOn, sessions: [joined] }, me, false)).toEqual({ sentOn: null, sessions: [joined] })
  expect(goOnWith({ ...shop, sessions: [ended] }, me, false)).toBe(null)
  // The folder named this conversation before the record could be written, or it is the one that sent the person on.
  expect(goOnWith({ ...shop, sentOn, sessions: [open] }, me, true)).toEqual({ sentOn: null, sessions: [joined] })
  expect(goOnWith({ ...shop, sentOn, sessions: [joined] }, me, true)).toBe(null)
})

// The same in the files: a folder where the conversation 'old' is named for the work 'shop'

const root = '/data/orchestra'
const heldPath = `${root}/held/key.json`
const workPath = `${root}/shop/work.json`
const logPath = `${root}/shop/log/0001.jsonl`
const text = (value: object): string => `${JSON.stringify(value, null, 2)}\n`

interface Beside {
  readonly title?: string | null
  readonly work?: Partial<Work>
  readonly lastLineAt?: number
  /** The helpers recorded as running. */
  readonly running?: readonly string[]
  readonly files?: Readonly<Record<string, string>>
  readonly answers?: readonly string[]
}

function beside({ title = 'Booking 2', work, lastLineAt = minutesAgo(1), running = [], files, answers }: Beside = {}) {
  const line = { at: timeAt(lastLineAt), kind: 'usage', session: 'shop-1', conversation: 'old' }
  const helpers = running.map((name) => [
    `${root}/shop/agents/${name}.json`,
    text({ name, session: 'shop-1', state: 'running', report: null }),
  ])
  return makeEngine({
    now,
    conversation: 'me',
    files: {
      [heldPath]: text({ conversation: 'old', title, work: 'shop' }),
      [workPath]: text({ ...shop, ...work }),
      [logPath]: `${JSON.stringify(line)}\n`,
      ...(Object.fromEntries(helpers) as Record<string, string>),
      ...files,
    },
    answers,
  })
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
    place: {
      conversation: 'me',
      workspace: '/shop',
      workspaceKey: 'key',
      roots: { data: root, cache: '/cache/orchestra', passedOver: [] },
    },
    signal: new AbortController().signal,
    patience: { msLeft: 0 },
    whatBars: async () => ((await look($, call)).kind === 'replaced' ? { kind: 'stopped' } : null),
    ...over,
  }
  return call
}
const as = (conversation: string): Partial<Call> => ({ place: { ...callIn(makeEngine().$).place, conversation } })

const read = (engine: Engine, path: string): unknown => JSON.parse(engine.files.get(path) ?? 'null')
const goOn = { kind: 'named', work: 'shop' } as const

test('beside a work gone quiet a call goes on unasked and says in one sentence what was worked on last', async () => {
  const lastLineAt = minutesAgo(6)
  const at = timeAt(lastLineAt)
  const when = `on ${at.slice(0, 10)} at ${at.slice(11, 16)}`
  const engine = beside({ lastLineAt })
  expect(await settleFolder(engine.$, callIn(engine.$), goOn)).toEqual({
    kind: 'free',
    work: 'shop',
    note: `'shop' was last worked on in 'Booking 2' ${when}. If that conversation is still open, it finishes what it is doing now and then stops.`,
  })
  expect(engine.asked).toEqual([])
  expect(engine.steps).toEqual([])

  const untitled = beside({ lastLineAt, title: null })
  expect(await settleFolder(untitled.$, callIn(untitled.$), { kind: 'new' })).toEqual({
    kind: 'free',
    work: null,
    note: `'shop' was last worked on in another conversation ${when}. If that conversation is still open, it finishes what it is doing now and then stops. That work stays as it is, unfinished.`,
  })
})

test('the sentence names each helper that had not reported', async () => {
  const reported = { name: 'C', session: 'shop-1', state: 'reported', report: 'reports/C.1.md' }
  // Sent out again after its first report.
  const again = { name: 'D', session: 'shop-1', state: 'running', report: 'reports/D.1.md' }
  const files = { [`${root}/shop/agents/C.json`]: text(reported), [`${root}/shop/agents/D.json`]: text(again) }
  const { $, asked } = beside({ lastLineAt: minutesAgo(120), running: ['A', 'B'], files })
  const settled = await settleFolder($, callIn($), { kind: 'here' })
  expect(settled.kind === 'free' && settled.note).toMatch(/ These agents had not reported: A, B, D\.$/)
  expect(asked).toEqual([])
})

test('beside a work going on the person is asked once, with the helpers whose work would be left behind', async () => {
  const question = (where: string, minutes: string): string =>
    `'shop' was last worked on in ${where}, ${minutes} ago. Go on here instead? If that conversation is still open, it finishes what it is doing now and then stops. Nothing it has saved is lost.`
  const cases: [Beside, string][] = [
    [{}, question("'Booking 2'", '1 minute')],
    [{ title: null, lastLineAt: minutesAgo(3) }, question('another conversation', '3 minutes')],
    [
      { lastLineAt: minutesAgo(6), running: ['A', 'B'] },
      `${question("'Booking 2'", '6 minutes')} 2 of its agents are still at work: A, B. What they have not saved in git stays in their own copies and is not part of the work.`,
    ],
  ]
  for (const [given, expected] of cases) {
    const { $, asked } = beside({ ...given, answers: [holderStrings.goOnHere] })
    expect(await settleFolder($, callIn($), goOn)).toMatchObject({ kind: 'free', work: 'shop' })
    expect(asked).toEqual([expected])
  }
})

test("while the person's stop stands, a fresh log asks nothing, and a helper recorded as running still asks", async () => {
  const stopped = { sessions: [{ ...session, stoppedAt: timeAt(minutesAgo(2)) }] }
  const quiet = beside({ work: stopped })
  expect(await settleFolder(quiet.$, callIn(quiet.$), goOn)).toMatchObject({ kind: 'free', work: 'shop' })
  expect(quiet.asked).toEqual([])
  const atWork = beside({ work: stopped, running: ['A'], answers: [holderStrings.goOnHere] })
  expect(await settleFolder(atWork.$, callIn(atWork.$), goOn)).toMatchObject({ kind: 'free', work: 'shop' })
  expect(atWork.asked).toEqual([holderStrings.question('shop', 'Booking 2', 1, ['A'])])
})

test("a call on the work here writes nothing where the work's folder is a link out of the data folder", async () => {
  const engine = beside({ files: { [heldPath]: text({ conversation: 'me', title: null, work: 'shop' }) } })
  const linked = (path: string, options?: { resolve: true }) =>
    path === `${root}/shop`
      ? Promise.resolve({ kind: 'dir', size: 0, mtimeMs: 0, isLink: options === undefined, realPath: '/old/shop' })
      : engine.$.fs.stat(path)
  const $ = { ...engine.$, fs: { ...engine.$.fs, stat: linked } } as unknown as EngineInterface
  const settled = await settleFolder($, callIn($), { kind: 'here' })
  expect(settled.kind === 'declined' && settled.refusal.reason).toContain(
    "it is a link to /old/shop, outside orchestra's",
  )
  // A folder of the data folder's own is the work's.
  expect((await settleFolder(engine.$, callIn(engine.$), { kind: 'here' })).kind).toBe('free')
  // And one that is gone is no link.
  engine.files.delete(workPath)
  engine.files.delete(logPath)
  expect((await settleFolder(engine.$, callIn(engine.$), { kind: 'here' })).kind).toBe('free')
})

test('a helper of an earlier session is not at work', async () => {
  const work = {
    sessions: [
      { ...session, end: shop.createdAt },
      { ...session, number: 2, name: 'shop-2' },
    ],
  }
  const { $, asked } = beside({ work, lastLineAt: minutesAgo(6), running: ['A'] })
  const settled = await settleFolder($, callIn($), goOn)
  expect(settled.kind === 'free' && settled.note).not.toMatch(/agents/)
  expect(asked).toEqual([])
})

test('a no changes no file, says where the work goes on, and ends what a typed start allowed', async () => {
  const there = "'shop' stays with 'Booking 2'. Nothing was changed."
  // Where no dialog opened, the answer alone can tell the person who is at work.
  const unasked = `${holderStrings.question('shop', 'Booking 2', 1, [])} ${holderStrings.noAnswer}`
  const again = 'Type /orchestra:start to be asked again.'
  const cases: [readonly string[], string][] = [
    [[holderStrings.leaveIt], there],
    [['yes, go on'], `${there} You answered: "yes, go on". ${again}`],
    [[''], unasked],
    [[], unasked],
  ]
  expect(holderStrings.noAnswer).toContain(again)
  for (const [answers, answer] of cases) {
    const engine = beside({ answers })
    const before = [...engine.files]
    await noteStart(engine.$, 'start')
    expect(await settleFolder(engine.$, callIn(engine.$), goOn)).toEqual({ kind: 'no', answer })
    expect([...engine.files]).toEqual(before)
    expect(await countsAsTyped(engine.$, null, 'open')).toBe(false)
  }
  const { $ } = beside({ answers: [holderStrings.leaveIt] })
  expect(await settleFolder($, callIn($), { kind: 'new' })).toEqual({
    kind: 'no',
    answer: `${there} ${holderStrings.ownFolder}`,
  })
})

test('what the other conversation writes while the dialog stands open is kept', async () => {
  const { $, files } = beside()
  const ask = (): Promise<string> => {
    files.set(workPath, text({ ...shop, remote: 'https://example.com/shop' }))
    return Promise.resolve(holderStrings.goOnHere)
  }
  const asking = { ...$, ui: { ...$.ui, ask } } as unknown as EngineInterface
  await settleFolder(asking, callIn(asking), goOn)
  expect(await takeFolder(asking, callIn(asking), 'shop')).toEqual({ kind: 'written' })
  expect(JSON.parse(files.get(workPath) ?? '')).toMatchObject({
    remote: 'https://example.com/shop',
    sessions: [{ conversations: [{ id: 'old' }, { id: 'me' }] }],
  })
})

test('a yes counts for the conversation that was asked about, and not for one that came meanwhile', async () => {
  const { $, files } = beside()
  const asked: string[] = []
  const ask = (question: string): Promise<string> => {
    asked.push(question)
    files.set(heldPath, text({ conversation: 'third', title: 'Till', work: 'shop' }))
    return Promise.resolve(asked.length === 1 ? holderStrings.goOnHere : holderStrings.leaveIt)
  }
  const asking: EngineInterface = { ...$, ui: { ...$.ui, ask } }
  expect((await settleFolder(asking, callIn(asking), goOn)).kind).toBe('no')
  expect(asked.map((question) => / in '(.*?)'/.exec(question)?.[1])).toEqual(['Booking 2', 'Till'])
})

test('a start typed anew ends a yes that was never used', async () => {
  const { $, asked } = beside({ answers: [holderStrings.goOnHere, holderStrings.leaveIt] })
  await settleFolder($, callIn($), { kind: 'new' })
  await noteStart($, 'start')
  expect((await settleFolder($, callIn($), { kind: 'new' })).kind).toBe('no')
  expect(asked.length).toBe(2)
})

test('a yes to a new work is kept for the conversation it was said of', async () => {
  const { $, asked, files } = beside({ answers: [holderStrings.goOnHere, holderStrings.leaveIt] })
  await settleFolder($, callIn($), { kind: 'new' })
  expect((await settleFolder($, callIn($), { kind: 'new' })).kind).toBe('free')
  expect(asked.length).toBe(1)
  files.set(heldPath, text({ conversation: 'third', title: null, work: 'shop' }))
  expect((await settleFolder($, callIn($), { kind: 'new' })).kind).toBe('no')
})

test('no question where orchestra sent the person on, until a conversation goes on with the work', async () => {
  for (const reason of ['git', 'outerRepository'] as const) {
    const { $, asked } = beside({ work: { sentOn: { reason, at: shop.createdAt } } })
    expect((await settleFolder($, callIn($), goOn)).kind).toBe('free')
    expect(asked).toEqual([])
    await takeFolder($, callIn($), 'shop')
    await settleFolder($, callIn($, as('third')), goOn)
    expect(asked.length).toBe(1)
  }
})

test('no question to the conversation that was cleared, which any other end forgets', async () => {
  const { $, asked } = beside()
  noteEnd('old', 'clear')
  expect((await settleFolder($, callIn($), goOn)).kind).toBe('free')
  expect(asked).toEqual([])
  noteEnd('old', 'other')
  expect((await settleFolder($, callIn($), goOn)).kind).toBe('no')
})

test('a call nobody typed is declined and changes nothing, and a script is told to go on in one conversation', async () => {
  const refusalOf = async (given: Beside, over: Partial<Call>): Promise<string> => {
    const engine = beside({ lastLineAt: minutesAgo(50_000), ...given })
    const settled = await settleFolder(engine.$, callIn(engine.$, { isTyped: false, ...over }), { kind: 'new' })
    expect(engine.steps).toEqual([])
    expect(engine.asked).toEqual([])
    return settled.kind === 'declined' ? settled.refusal.reason : settled.kind
  }
  const declined =
    "The work in this folder was last worked on in 'Booking 2'. Type /orchestra:start there or here to go on."
  expect(await refusalOf({}, {})).toBe(declined)
  expect(await refusalOf({}, { origin: 'peer' })).toBe(declined)
  expect(await refusalOf({}, { origin: 'sdk' })).toBe(`${declined} ${holderStrings.oneConversation}`)
  expect(holderStrings.oneConversation).toMatch(/--resume <session-id>/)
  expect(await refusalOf({ title: null }, {})).toMatch(
    /^The work in this folder was last worked on in another conversation\. /,
  )
  expect(await refusalOf({ work: { sessions: [{ ...session, end: shop.createdAt }] } }, {})).toBe('free')
  const unclear = /^Which conversation works in this folder is not known, /
  expect(await refusalOf({ files: { [heldPath]: '{' } }, {})).toMatch(unclear)
})

test('a replaced conversation beside an ended session is told that the work went on, and not that it goes on', async () => {
  const sessions = [{ ...session, end: shop.createdAt }]
  const cases: [string | null, string][] = [
    ['Booking 2', "'Booking 2'"],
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

test('a damaged file counts as old, and one that a later orchestra wrote is named', async () => {
  const brokenLog = beside({ files: { [logPath]: '{"at":' } })
  expect((await settleFolder(brokenLog.$, callIn(brokenLog.$), goOn)).kind).toBe('free')
  expect(brokenLog.asked).toEqual([])

  const brokenHeld = beside({ files: { [heldPath]: '{"conversation":' } })
  const { $ } = brokenHeld
  const unknown = await settleFolder($, callIn($), { kind: 'here' })
  expect(unknown.kind === 'declined' && unknown.refusal.reason).toMatch(
    /^Which conversation works in this folder is not known, since \/data\/orchestra\/held\/key\.json cannot be read: /,
  )
  expect(await settleFolder($, callIn($), goOn)).toEqual({ kind: 'free', work: 'shop', note: null })
  await takeFolder($, callIn($), 'shop')
  expect(read(brokenHeld, heldPath)).toEqual({ conversation: 'me', title: null, work: 'shop' })

  const newer = beside({ files: { [workPath]: text({ ...shop, format: 2, pluginVersion: '1.4.0' }) } })
  const settled = await settleFolder(newer.$, callIn(newer.$), goOn)
  expect(settled.kind === 'declined' && settled.refusal.reason).toMatch(/^This work was written by orchestra 1\.4\.0\./)
})

test('nobody goes on with a work whose record is damaged, and a new one can begin beside it', async () => {
  for (const goal of [goOn, { kind: 'here' }] as const) {
    const { $, asked, steps } = beside({ lastLineAt: minutesAgo(6), files: { [workPath]: '{' } })
    const settled = await settleFolder($, callIn($), goal)
    expect(settled.kind === 'declined' && settled.refusal.reason).toMatch(
      /^Nobody can go on with 'shop', since \/data\/orchestra\/shop\/work\.json cannot be read: /,
    )
    expect([asked, steps]).toEqual([[], []])
  }
  const { $ } = beside({ lastLineAt: minutesAgo(6), files: { [workPath]: '{' } })
  expect((await settleFolder($, callIn($), { kind: 'new' })).kind).toBe('free')
})

test('a file or a folder that another program holds does not count as old, and the answer names it', async () => {
  const [logs, helpers] = [`${root}/shop/log`, `${root}/shop/agents`]
  for (const path of [heldPath, workPath, logPath, `${helpers}/A.json`, logs, helpers]) {
    const { $, asked, steps } = beside({ lastLineAt: minutesAgo(6), running: ['A'] })
    const unless =
      <T>(open: (asIs: string) => Promise<T>) =>
      (asIs: string): Promise<T> =>
        asIs === path ? Promise.reject(new Error(`${path} failed: EBUSY`)) : open(asIs)
    const shut = {
      ...$,
      fs: { ...$.fs, read: unless($.fs.read), list: unless($.fs.list) },
    } as unknown as EngineInterface
    const settled = await settleFolder(shut, callIn(shut), goOn)
    expect(settled.kind === 'declined' && settled.refusal.reason).toMatch(`${path} cannot be read: `)
    expect([asked, steps]).toEqual([[], []])
  }
})

test('where no work stands, a call that changes the folder takes nothing', async () => {
  const { $, files } = makeEngine({ now })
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
  await noteStart($, 'start')
  state.set('isReplaced', true)
  expect(await takeFolder($, callIn($), 'shop')).toEqual({ kind: 'written' })
  expect(read(engine, heldPath)).toEqual({ conversation: 'me', title: null, work: 'shop' })
  expect(read(engine, workPath)).toEqual({
    ...shop,
    sessions: [
      { ...session, conversations: [...session.conversations, { id: 'me', title: null, since: timeAt(now) }] },
    ],
  })
  expect(Object.fromEntries(state)).toEqual({
    heldWork: 'shop',
    typedStart: null,
    folderYes: null,
    isReplaced: false,
    offered: true,
  })
})

test('a conversation that is named already writes nothing anew, and its title and the mark to go on elsewhere stay', async () => {
  const { $, steps } = beside({ work: { sentOn: { reason: 'git', at: shop.createdAt } } })
  expect(await takeFolder($, callIn($, as('old')), 'shop')).toEqual({ kind: 'written' })
  expect(steps).toEqual([])
})

test('the folder is taken once its file names the conversation, and a second call enters it in the record', async () => {
  const engine = beside()
  const { $ } = engine
  engine.holdFile(workPath, 'EBUSY', 1)
  expect(await takeFolder($, callIn($), 'shop')).toEqual({ kind: 'written' })
  expect(read(engine, workPath)).toEqual(shop)
  await takeFolder($, callIn($), 'shop')
  expect(read(engine, workPath)).toMatchObject({ sessions: [{ conversations: [{ id: 'old' }, { id: 'me' }] }] })
})

test('a conversation whose place was taken in the same moment is not told that it has the folder', async () => {
  const { $ } = beside()
  const whatBars = () => Promise.resolve({ kind: 'stopped' } as const)
  expect(await takeFolder($, callIn($, { whatBars }), 'shop')).toEqual({ kind: 'stopped' })
})

test('a new work has the folder before it has a file of its own', async () => {
  const engine = beside()
  expect(await takeFolder(engine.$, callIn(engine.$), 'till')).toEqual({ kind: 'written' })
  expect(read(engine, heldPath)).toEqual({ conversation: 'me', title: null, work: 'till' })
  expect([...engine.files.keys()].filter((path) => path.startsWith(`${root}/till/`))).toEqual([])
})

// The agents that died with an earlier process

const agentPath = (name: string): string => `${root}/shop/agents/${name}.json`

/**
 * Beside the work as `beside` makes it, five records of `shop-1`: A, B and C read running or dispatched, D has reported,
 * and E was sent out in an earlier session. Claude Code lists C's agent alone, as at work, as after a `/clear`.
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
  const listed = [{ id: 'id-C', status: 'running' }]
  const $ = { ...engine.$, agent: { list: () => Promise.resolve(listed) } } as unknown as EngineInterface
  const states = () =>
    ['A', 'B', 'C', 'D', 'E'].map((name) => (read(engine, agentPath(name)) as { state: string } | null)?.state)
  return { ...engine, $, states }
}

test('a conversation that takes the folder sets to stopped each agent of the session that does not run', async () => {
  const engine = withAgents({ answers: [holderStrings.goOnHere] })
  const { $, asked } = engine
  expect(await settleFolder($, callIn($), goOn)).toMatchObject({ kind: 'free', work: 'shop' })
  // The question comes before the marking, so it still names those recorded as running.
  expect(asked).toEqual([holderStrings.question('shop', 'Booking 2', 1, ['A', 'C'])])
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
  expect(read(engine, heldPath)).toEqual({ conversation: 'me', title: null, work: 'shop' })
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
  const $ = { ...engine.$, fs: { ...engine.$.fs, read } } as unknown as EngineInterface
  expect(await takeFolder($, callIn($), 'shop')).toEqual({ kind: 'written' })
  expect(engine.states()).toEqual(['ended', 'stopped', 'running', 'reported', 'running'])
})

test('a record that is not JSON is no fault at each later call, and one another program held still is', async () => {
  const engine = withAgents({ files: { [agentPath('F')]: '{"cut' } })
  const issues = () => [...engine.files.keys()].filter((path) => path.includes('/issues/'))
  await takeFolder(engine.$, callIn(engine.$), 'shop')
  await takeFolder(engine.$, callIn(engine.$), 'shop')
  expect(issues()).toEqual([])
  expect(engine.states()).toEqual(['stopped', 'stopped', 'running', 'reported', 'running'])
  const held = withAgents({ files: { [agentPath('F')]: '{"cut' } })
  held.holdFile(agentPath('A'), 'EBUSY', 100)
  await takeFolder(held.$, callIn(held.$), 'shop')
  expect([...held.files.keys()].filter((path) => path.includes('/issues/'))).toHaveLength(1)
})

// The look

test('a replaced conversation writes nothing into the work until a typed start takes the folder back', async () => {
  const { $, files } = beside({ answers: [holderStrings.goOnHere] })
  const first = callIn($, as('old'))
  await takeFolder($, first, 'shop')
  expect((await look($, first)).kind).toBe('holds')
  files.set(heldPath, text({ conversation: 'third', title: 'Till', work: 'shop' }))
  expect(await look($, first)).toEqual({
    kind: 'replaced',
    by: { conversation: 'third', title: 'Till', work: 'shop' },
  })
  const before = [...files]
  const barred: Call = {
    ...first,
    whatBars: async () => ((await look($, first)).kind === 'replaced' ? { kind: 'stopped' } : null),
  }
  expect(await writeText($, barred, `${root}/shop/plan.md`, 'late')).toEqual({ kind: 'stopped' })
  expect([...files]).toEqual(before)
  expect((await settleFolder($, { ...first, isTyped: false }, goOn)).kind).toBe('declined')

  expect((await settleFolder($, first, goOn)).kind).toBe('free')
  await takeFolder($, first, 'shop')
  expect((await look($, first)).kind).toBe('holds')
})

test('a plain chat is a stranger, and a folder whose file is gone or damaged is told apart', async () => {
  const { $, files } = beside()
  expect(await look($, callIn($))).toEqual({ kind: 'stranger' })
  await takeFolder($, callIn($), 'shop')
  files.delete(heldPath)
  expect(await look($, callIn($))).toEqual({ kind: 'replaced', by: null })
  files.set(heldPath, '{')
  expect(await look($, callIn($))).toMatchObject({ kind: 'unknown', file: { path: heldPath, cause: 'broken' } })
})

test('the newest word of the person decides between two conversations', async () => {
  const { $, files } = beside({ lastLineAt: minutesAgo(6) })
  const first = callIn($, as('old'))
  const settled = async () =>
    (await settleFolder($, { ...first, isTyped: await countsAsTyped($, null, 'open') }, goOn)).kind
  await noteStart($, 'start')
  await noteTurn($, 'one')
  await takeFolder($, first, 'shop')
  files.set(heldPath, text({ conversation: 'third', title: null, work: 'shop' }))
  expect(await settled()).toBe('declined')
  await noteStart($, 'start')
  expect(await settled()).toBe('free')
})
