import type { SessionLoadInput, SessionLoadResult, SessionMessage } from 'claude-code'
import { expect, test } from 'claude-code/testing'
import { answerLoad, lookUpWork, registerTools, takeUp } from '../mod/events/session.ts'
import { takePrompt } from '../mod/events/turn.ts'
import { takeFolder } from '../mod/io/holder.ts'
import { refusedTools } from '../mod/io/refused-tools.ts'
import { makeScope } from '../mod/io/scope.ts'
import { takeoverStrings } from '../mod/text/takeover.ts'
import { at, faultsIn, held, makeCaller, me, run, shownIn, worked } from './caller.ts'
import { type Given, standIn } from './engine.ts'

test('each tool is registered by name, and one that is refused costs only itself', async () => {
  // The words of docs/platform.md, D2.
  const begin = 'orchestra: $.tool.register: allowedMcpServers (managed): plugins outside policy may not add tools'
  const engine = makeCaller({}, { begin })
  await registerTools(engine.$)
  expect(engine.tools).toHaveLength(14)
  expect(engine.tools.map(({ name }) => name)).not.toContain('begin')
  // Claude Code lists a tool by its name alone as long as nothing is said of it.
  expect(engine.tools.filter((spec) => 'isDeferred' in spec)).toEqual([])
  expect(refusedTools()).toEqual([{ operation: 'begin', reason: begin }])
  // What is kept there `status` would print as well.
  expect(engine.state.get('refusedCalls')).toBeUndefined()
  expect(faultsIn(engine)).toEqual([])
})

test('a tool that Claude Code does not take for a mistake of ours is a fault as well', async () => {
  const open = 'orchestra: $.tool.register: inputSchema.type must be "object" (host check)'
  const engine = makeCaller({}, { open })
  await registerTools(engine.$)
  expect(engine.tools).toHaveLength(14)
  expect(refusedTools()).toEqual([{ operation: 'open', reason: open }])
  expect(faultsIn(engine)).toHaveLength(1)
  expect(shownIn(engine)[0]).toStartWith('Orchestra had a fault of its own in "open".')
})

test('git is asked about a folder once in a process, and once more where it refused or did not come back', async () => {
  const folderOf = (root: string, answers: readonly (() => Promise<unknown>)[]) => {
    let asked = 0
    const engine = makeCaller({ files: { [`${root}/a.txt`]: '' } })
    const $ = standIn(engine.$, {
      session: { root: () => Promise.resolve(root) },
      process: { run: () => (answers[asked++] ?? Promise.reject.bind(Promise, new Error('asked too often')))() },
    })
    return { find: async () => (await makeScope($, run)).place.workspace, asked: () => asked }
  }
  const gives =
    (exitCode: number, stdout: string, stderr = '') =>
    () =>
      Promise.resolve({ exitCode, stdout, stderr })

  // The repository does not ignore the folder.
  const owned = gives(1, '')
  const one = folderOf('/one/below', [gives(0, '../.git\n/one\n'), owned])
  expect([await one.find(), await one.find(), one.asked()]).toEqual(['/one', '/one', 2])
  // The person's /cd leads to another folder.
  expect(await folderOf('/two', [gives(0, '.git\n/two\n')]).find()).toBe('/two')

  const refused = gives(128, '', 'fatal: detected dubious ownership in repository')
  const three = folderOf('/three/below', [refused, gives(0, '../.git\n/three\n'), owned])
  expect([await three.find(), await three.find()]).toEqual(['/three/below', '/three'])

  const four = folderOf('/four', [() => Promise.reject(new Error('still running')), gives(0, '.git\n/four\n')])
  await expect(four.find()).rejects.toThrow('find the folder')
  expect(await four.find()).toBe('/four')
})

// A conversation that is taken up again, branched or rewound
//
// The kit raises neither the write by which Claude Code gives a kept value back nor a `session.load`. That mod/index.ts
// answers the first is proven by `scripts/drive.sh <folder> work`, whose second process goes on with the work.

const typed = { text: 'go on', wait: false, origin: { kind: 'composer' } } as const

test('a conversation taken up again or branched has the work the folder says, and hears once who else holds it', async () => {
  const later = { files: { ...worked(me).files, [held]: JSON.stringify({ conversation: me, title: null, work: 'cart' }) } }
  const damaged = { files: { [held]: '{"con' } }
  const cases: readonly (readonly [string, Given, { work: string | null; offered?: true; says?: string }])[] = [
    ['its own work', worked(me), { work: 'shop', offered: true }],
    // The person answers the closing message here.
    ['its own work, whose session has ended', worked(me, { end: at }), { work: 'shop', offered: true }],
    ['a later work of its own', later, { work: 'cart', offered: true }],
    // So stands a branch, which has an id of its own, and a conversation whose work was taken over meanwhile.
    ['the work of another conversation', worked('another'), { work: 'shop', says: takeoverStrings.goesOn('shop-1') }],
    ['no work any more', {}, { work: null }],
    ['a damaged file', damaged, { work: 'shop' }],
  ]
  for (const [name, given, { work, offered, says }] of cases) {
    const engine = makeCaller(given)
    const append = ({ message }: { message: unknown }) => Promise.resolve({ message, uuid: 'u' })
    const $ = standIn(engine.$, { session: { append } })
    const before = [...engine.files]
    const found = await takeUp($, await makeScope($, run), 'shop')
    expect([name, found, engine.state.get('offered')]).toEqual([name, work, offered])
    engine.state.set('heldWork', found)
    for (let prompt = 1; prompt <= 2; prompt += 1) await takePrompt($, typed, run)
    expect([name, shownIn(engine), [...engine.files]]).toEqual([name, says === undefined ? [] : [says], before])
  }
})

test('the work a conversation takes is kept in its transcript, and once more where a rewind went back behind it', async () => {
  const engine = makeCaller(worked(me))
  const kept: unknown[] = []
  const set = (ref: { key: string }, value: unknown, options?: unknown) => {
    if (ref.key === 'heldWork') kept.push([value, options])
    engine.state.set(ref.key, value)
    return Promise.resolve({ isSet: true, version: 1 })
  }
  const $ = standIn(engine.$, { state: { set } })
  const shop = ['shop', { lasts: 'transcript' }]
  await takeFolder($, await makeScope($, run), 'shop')
  expect(kept).toEqual([shop])

  const load = (e: SessionLoadInput, loaded: SessionLoadResult) => answerLoad($, e, { ...run, goOn: () => Promise.resolve(loaded) })
  const messages: SessionMessage[] = [{ role: 'user', text: 'hello', toolUses: [] }]
  // A resume, a branch and a clear put another conversation here, whose own work Claude Code gives back.
  for (const e of [{ id: 'another' }, { messages }, { messages: [] }]) await load(e, { id: 'another' })
  await load({ id: me, messages }, { skip: 'Not now' })
  expect(kept).toEqual([shop])
  expect(await load({ id: me, messages }, { id: me })).toEqual({ id: me })
  expect(kept).toEqual([shop, shop])
  engine.state.delete('heldWork')
  await load({ id: me, messages }, { id: me })
  expect(kept).toHaveLength(2)
})

test('a conversation whose transcript lacks its work gets it from the folder, and a new one is not looked up', async () => {
  const transcriptPath = '/home/ada/transcript.jsonl'
  const start = async (conversation: string, isNew: boolean) => {
    const engine = makeCaller(worked(conversation))
    if (!isNew) engine.files.set(transcriptPath, '{}')
    await lookUpWork(standIn(engine.$, { session: { info: () => Promise.resolve({ transcriptPath, platform: 'linux' }) } }), run)
    return [engine.state.get('heldWork'), engine.state.get('offered')]
  }
  expect(await start(me, false)).toEqual(['shop', true])
  expect(await start('another', false)).toEqual([undefined, undefined])
  expect(await start(me, true)).toEqual([undefined, undefined])
})

test('a conversation that no longer holds its work is barred from the files of it', async () => {
  const barOf = async (given: Given) => {
    const engine = makeCaller(given)
    const scope = await makeScope(engine.$, run)
    engine.state.set('heldWork', await takeUp(engine.$, scope, 'shop'))
    return scope.whatBars()
  }
  expect(await barOf(worked('other'))).toEqual({ kind: 'stopped' })
  expect(await barOf({ files: { [held]: '{"con' } })).toMatchObject({ kind: 'unreadable', file: { path: held } })
  expect(await barOf(worked(me))).toBeNull()
})
