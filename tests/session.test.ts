import type { EngineInterface } from 'claude-code'
import { expect, test } from 'claude-code/testing'
import type { Work } from '../mod/core/records.ts'
import { refusedTools } from '../mod/io/refused-tools.ts'
import { makeScope } from '../mod/io/scope.ts'
import { findHeldWork, lastWorkOf, registerTools } from '../mod/events/session.ts'
import { data, faultsIn, held, makeCaller, me, recorded, run, shownIn, worked } from './caller.ts'

test('each tool is registered by name, and one that is refused costs only itself', async () => {
  // The words of docs/platform.md, D2.
  const begin = 'orchestra: $.tool.register: allowedMcpServers (managed): plugins outside policy may not add tools'
  const engine = makeCaller({}, { begin })
  await registerTools(engine.$)
  expect(engine.tools).toHaveLength(16)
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
  expect(engine.tools).toHaveLength(16)
  expect(refusedTools()).toEqual([{ operation: 'open', reason: open }])
  expect(faultsIn(engine)).toHaveLength(1)
  expect(shownIn(engine)[0]).toStartWith('Orchestra had a fault of its own in "open".')
})

test('git is asked about a folder once in a process, and once more where it refused or did not come back', async () => {
  const folderOf = (root: string, answers: readonly (() => Promise<unknown>)[]) => {
    let asked = 0
    const engine = makeCaller({ files: { [`${root}/a.txt`]: '' } })
    const $ = {
      ...engine.$,
      session: { ...engine.$.session, root: () => Promise.resolve(root) },
      process: { run: () => (answers[asked++] ?? Promise.reject.bind(Promise, new Error('asked too often')))() },
    } as unknown as EngineInterface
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

test('the work a conversation went on with last is found at the start, and its tools are offered', async () => {
  const since = (name: string, id: string, at: string): Work => ({
    ...recorded,
    name,
    sessions: recorded.sessions.map((one) => ({ ...one, conversations: [{ id, title: null, since: at }] })),
  })
  const works = [
    since('old', me, '2026-01-02T03:04:05+00:00'),
    since('newest', 'other', '2026-03-02T03:04:05+00:00'),
    // Later than `old`, though its text sorts before it.
    since('new', me, '2026-01-02T01:04:05-05:00'),
  ]
  expect(lastWorkOf(works, me)?.name).toBe('new')
  expect(lastWorkOf(works, 'nobody')).toBeNull()

  // The folder's file names `shop`, to which this conversation went back after it had begun `new`.
  const mine = { conversations: [{ id: me, title: null, since: '2025-01-02T03:04:05+00:00' }] }
  const engine = makeCaller(worked(me, mine))
  engine.files.set(`${data}/new/work.json`, JSON.stringify(works[2]))
  await findHeldWork(engine.$, await makeScope(engine.$, run))
  expect([engine.state.get('heldWork'), engine.state.get('offered')]).toEqual(['shop', true])

  // Between two sessions the work is still this conversation's, and the person answers its closing message here.
  const between = makeCaller(worked(me, { end: recorded.createdAt }))
  await findHeldWork(between.$, await makeScope(between.$, run))
  expect([between.state.get('heldWork'), between.state.get('offered')]).toEqual(['shop', true])

  const plain = makeCaller(worked('other'))
  await findHeldWork(plain.$, await makeScope(plain.$, run))
  expect([plain.state.get('heldWork'), plain.state.get('offered')]).toEqual([null, undefined])
})

test('a conversation that was replaced is barred from the files of the work, and a stranger is not', async () => {
  const barOf = async (file: string | null, conversations: string[]) => {
    const own = conversations.map((id) => ({ id, title: null, since: recorded.createdAt }))
    const engine = makeCaller(worked('other', { conversations: own }))
    const scope = await makeScope(engine.$, run)
    await findHeldWork(engine.$, scope)
    if (file !== null) engine.files.set(held, file)
    return scope.whatBars()
  }
  expect(await barOf(null, ['other', me])).toEqual({ kind: 'stopped' })
  expect(await barOf('{"con', [me])).toMatchObject({ kind: 'unreadable', file: { path: held } })
  expect(await barOf(null, ['other'])).toBeNull()
})
