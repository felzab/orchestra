// Two conversations in one folder: 'old', whose `$` these tests hold, has worked on the work 'shop', and 'new' takes over.
import type { EngineInterface } from 'claude-code'
import { expect, test } from 'claude-code/testing'
import { keyOf } from '../mod/core/paths.ts'
import type { Work } from '../mod/core/records.ts'
import { timeAt } from '../mod/core/time.ts'
import { stepBack } from '../mod/events/holder.ts'
import { isOffered } from '../mod/events/offer.ts'
import { makeScope } from '../mod/events/session.ts'
import { beginTurn } from '../mod/events/turn.ts'
import { noteStart, takeFolder } from '../mod/io/holder.ts'
import { logLine } from '../mod/io/log.ts'
import { forget } from '../mod/io/store.ts'
import type { Run } from '../mod/ops/do.ts'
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

/** The folder as 'old' holds it, with a turn of its own and a line in the log behind it. */
async function holding() {
  const engine = makeEngine({
    now,
    conversation: 'old',
    env: { HOME: '/home/ada' },
    files: { '/shop/a.txt': '', [`${data}/shop/work.json`]: JSON.stringify(shop) },
  })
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
  await takeFolder($, scope, 'shop')
  await logLine($, scope, 'configured', {})
  let turns = 0
  const turn = () => beginTurn($, { text: 'go on', turnId: `turn-${String((turns += 1))}` }, run)
  await turn()
  const takeOver = (title: string | null, work = 'shop', conversation = 'new') =>
    engine.files.set(heldPath, JSON.stringify({ conversation, title, work }))
  return { ...engine, $, scope, shown, toModel, turn, takeOver }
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
    expect(old.toModel).toEqual([takeoverStrings.forModel(sentence)])
    expect(old.toModel[0]).toContain(sentence)
  }
})

test('from the sentence on it is a plain chat: no tools, not a word more, and its edits pass', async () => {
  const old = await holding()
  expect(await isOffered(old.$)).toBe(true)
  old.takeOver('Booking 2')
  await old.turn()
  expect(await isOffered(old.$)).toBe(false)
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
