// Two conversations in one folder: 'old', whose `$` these tests hold, has worked on the work 'shop', and 'new' takes over.
import type { EngineInterface } from 'claude-code'
import { expect, test } from 'claude-code/testing'
import { keyOf } from '../mod/core/paths.ts'
import type { Work } from '../mod/core/records.ts'
import { timeAt } from '../mod/core/time.ts'
import type { Call, Operation } from '../mod/core/types.ts'
import { stepBack } from '../mod/events/holder.ts'
import { isOffered, setOffered } from '../mod/events/offer.ts'
import { makeScope } from '../mod/events/session.ts'
import { beginTurn } from '../mod/events/turn.ts'
import { recordFault } from '../mod/io/fault.ts'
import { countsAsTyped, look, noteStart, settleFolder, takeFolder } from '../mod/io/holder.ts'
import { logLine } from '../mod/io/log.ts'
import { forget } from '../mod/io/store.ts'
import { answerCall, type Run } from '../mod/ops/do.ts'
import { holderStrings } from '../mod/text/holder.ts'
import { takeoverStrings } from '../mod/text/takeover.ts'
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
  capabilities: { git: null, remote: null, publish: null, browser: null, gh: null, ci: null },
  pluginVersion: '1.0.0',
  createdAt: start,
  confirmed: start,
  copiedFrom: null,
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
      account: null,
      way: 'full',
      wayReason: null,
      changedLinesAtOpen: null,
      unchecked: false,
    },
  ],
}

const run: Run = { signal: new AbortController().signal, know: () => undefined }

interface Started {
  readonly conversation?: string
  readonly files?: Iterable<readonly [string, string]>
  readonly state?: Iterable<readonly [string, unknown]>
  readonly answers?: readonly string[]
}

/** A conversation in the folder, with the files and the state it finds there. */
async function started({ conversation = 'old', files = [], state = [], answers = [] }: Started = {}) {
  const engine = makeEngine({
    now,
    conversation,
    env: { HOME: '/home/ada' },
    files: { '/shop/a.txt': '', [`${data}/shop/work.json`]: JSON.stringify(shop), ...Object.fromEntries(files) },
    answers,
  })
  for (const [key, value] of state) engine.state.set(key, value)
  // The store keeps the open segment of a log in the module, where the test before may have left one.
  forget(`${data}/shop`)
  const shown: string[] = []
  const toModel: string[] = []
  const $ = {
    ...engine.$,
    process: { run: () => Promise.reject(new Error('$.process.run(git) failed to start: ENOENT')) },
    session: {
      ...engine.$.session,
      append: ({ message }: { message: { content: { text: string }[] } }) => {
        toModel.push(...message.content.map(({ text }) => text))
        return Promise.resolve({ message, uuid: 'u' })
      },
    },
    ui: { ...engine.$.ui, log: (text: string) => shown.push(text) },
  } as unknown as EngineInterface
  const scope = await makeScope($, run.signal)
  let turns = 0
  const turn = () => beginTurn($, { text: 'go on', turnId: `turn-${String((turns += 1))}` }, run)
  const takeOver = (title: string | null, work = 'shop', conversation = 'new') =>
    engine.files.set(heldPath, JSON.stringify({ conversation, title, work }))
  return { ...engine, $, scope, shown, toModel, turn, takeOver }
}

/** The folder as 'old' holds it, with a turn of its own and a line in the log behind it. */
async function holding() {
  const old = await started()
  await takeFolder(old.$, old.scope, 'shop')
  await logLine(old.$, old.scope, 'configured', {})
  await old.turn()
  return old
}

/** Asks what the hook on an edit of the coordinator's asks, and refuses the edit with the sentence. */
const edit = async ({ $, scope }: Awaited<ReturnType<typeof holding>>): Promise<string> =>
  (await stepBack($, scope)) ?? 'edited'

const goesOn = (where: string): string =>
  `This work goes on in ${where}. I have changed nothing. Type /orchestra:start to go on here.`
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
    expect(old.toModel).toEqual([takeoverStrings.forModel(sentence, false)])
    expect(old.toModel[0]).toContain(sentence)
  }
})

test('from the sentence on it is a plain chat: no tools, not a word more, and its edits pass', async () => {
  const old = await holding()
  expect(await isOffered(old.$)).toBe(true)
  old.takeOver('Booking 2')
  await old.turn()
  expect(await isOffered(old.$)).toBe(false)
  expect(old.toModel[0]).toContain('tools are gone')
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

test('a typed start that still counts is told nothing, and a typed setup keeps its tools', async () => {
  const starting = await holding()
  starting.takeOver('Booking 2')
  await noteStart(starting.$, starting.scope, 'start')
  await starting.turn()
  await starting.turn()
  expect([starting.shown, await isOffered(starting.$)]).toEqual([[], true])

  const settingUp = await holding()
  settingUp.takeOver('Booking 2')
  await noteStart(settingUp.$, settingUp.scope, 'setup')
  await settingUp.turn()
  expect([settingUp.shown.length, await isOffered(settingUp.$)]).toEqual([1, true])
  expect(settingUp.toModel[0]).toContain(goesOn("'Booking 2'"))
  expect(settingUp.toModel[0]).not.toContain('tools are gone')
})

test('a page typed after the sentence has the tools, in its turn and in later ones', async () => {
  const old = await holding()
  old.takeOver('Booking 2')
  await old.turn()
  await setOffered(old.$, true)
  await noteStart(old.$, old.scope, 'setup')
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
  old.state.clear()
  await old.turn()
  expect(old.shown).toEqual([])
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
})

test('the offer of the tools and a typed start outlive a reload', async () => {
  const me = await started({ conversation: 'me' })
  await setOffered(me.$, true)
  await noteStart(me.$, me.scope, 'start')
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
  const me = await started({ conversation: 'me', state: [['passOnce', { reason: 'the person agreed' }]] })
  const operation: Operation = {
    name: 'planted',
    summary: 'Does nothing',
    input: { type: 'object', properties: {}, additionalProperties: false },
    callers: ['coordinator'],
    changes: 'nothing',
    handler: () => Promise.resolve({ kind: 'ran', text: 'done' }),
    byHand: ['Do nothing.'],
  }
  const ask = () => Promise.resolve({ reason: 'No.', instead: null, isPassable: true })
  const registry = { operations: [operation], holds: [{ name: 'planted', ask }] }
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
