// The refusal of an order whose paths another writer is ordered to change, asked by `brief` beside the registry's others.
import type { EngineInterface } from 'claude-code'
import { expect, test } from 'claude-code/testing'
import { briefFile } from '../mod/core/paths.ts'
import type { PlannedItem } from '../mod/core/records.ts'
import type { JsonObject } from '../mod/core/types.ts'
import { answerCall } from '../mod/ops/do.ts'
import { makeRegistry } from '../mod/ops/registry.ts'
import { agentFiles, callOf, data, makeCaller, me, recorded, run, withGit, worked } from './caller.ts'
import { makeGit } from './git.ts'

const shop = `${data}/shop`
const design = `${shop}/design/shop-2.md`

const itemOf = (id: string, paths: readonly string[]): PlannedItem => ({
  id,
  title: 'A part',
  paths,
  requirements: [],
  premises: [],
})

/** The work `shop`, whose plan has S1 and S2 with these paths, in a folder with git. */
function shopOf(one: readonly string[], two: readonly string[]) {
  const conversations = [{ id: me, title: null, since: recorded.createdAt }]
  const plan = JSON.stringify({ format: 1, sessions: [], items: [itemOf('S1', one), itemOf('S2', two)] })
  const engine = makeCaller({ files: { ...worked(me, { conversations, way: 'normal' }).files, [`${shop}/plan.json`]: plan } })
  const git = makeGit(engine.files)
  for (const args of [
    ['init', '-b', 'main'],
    ['add', '-A'],
    ['commit', '-m', 'first'],
  ]) {
    expect([args, git.run('/shop', args).exitCode]).toEqual([args, 0])
  }
  const { $, ...rest } = withGit(engine, git)
  const running = new Set<string>()
  const list = () => Promise.resolve([...running].map((id) => ({ id, type: 'orchestra:writer', status: 'running' })))
  const more = { agent: { list }, plugin: { root: '/plugin' } }
  return { ...rest, git, running, $: { ...$, ...more } as unknown as EngineInterface }
}
type Shop = ReturnType<typeof shopOf>

/** Calls `brief` as the coordinator does, and gives its exit code and its text. */
async function brief({ $ }: Shop, input: JsonObject) {
  const { exitCode, text } = await answerCall($, makeRegistry($), callOf('brief', 'coordinator', input), run)
  return { exitCode, text }
}

const hasOrder = ({ files }: Shop, name: string): boolean => files.has(briefFile(shop, name))

/** Lets the agent `a1` run on the order S1-BUILD. */
function start({ files, running }: Shop): void {
  for (const [path, text] of Object.entries(agentFiles('a1', 'S1-BUILD'))) files.set(path, text)
  running.add('a1')
}

const first = { item: 'S1', job: 'build' }
const other = { item: 'S2', job: 'build' }

test("an order is refused whose path is another writer's, or a folder above or below it, with that writer's name", async () => {
  for (const [theirs, own, more] of [
    ['src/a.ts', 'src/a.ts'],
    ['src/a.ts', 'src/'],
    ['src', 'src/a.ts'],
    ['src/a.ts', './src'],
    ['src/a.ts', 'src\\a.ts'],
    [design, design],
    // The paths of the call count as the item's do.
    ['src/a.ts', 'docs/a.md', 'src/a.ts'],
  ] as const) {
    const folder = shopOf([theirs], [own])
    expect((await brief(folder, first)).exitCode).toBe(0)
    start(folder)
    const { exitCode, text } = await brief(folder, { ...other, ...(more === undefined ? {} : { paths: [more] }) })
    expect([own, exitCode, hasOrder(folder, 'S2-BUILD')]).toEqual([own, 1, false])
    expect(text).toContain(`the agent "S1-BUILD" already has an order to change \`${theirs}\` that is not finished`)
    expect(text).toContain(`This order would change \`${more ?? own}\``)
  }
})

test('an order goes out whose paths are only alike in letters, or that names none', async () => {
  for (const own of [['src/a.tsx'], ['src/ab/c.ts'], ['docs/'], []]) {
    const folder = shopOf(['src/a.ts'], own)
    await brief(folder, first)
    start(folder)
    expect([own, (await brief(folder, other)).exitCode]).toEqual([own, 0])
  }
})

test('of two orders on one path the second is refused though the first was not dispatched, and override passes it', async () => {
  const folder = shopOf(['src/a.ts'], ['src/a.ts'])
  expect((await brief(folder, first)).exitCode).toBe(0)
  const refused = await brief(folder, other)
  expect([refused.exitCode, hasOrder(folder, 'S2-BUILD')]).toEqual([1, false])
  expect(refused.text).toContain('"S1-BUILD"')

  // So is one whose agent is starting, which has a record and no id yet.
  const record = agentFiles('a1', 'S1-BUILD', { agentId: null, state: 'dispatched' })
  const path = `${shop}/agents/S1-BUILD.json`
  folder.files.set(path, record[path] ?? '')
  expect((await brief(folder, other)).exitCode).toBe(1)

  folder.state.set('passOnce', 'S1 was given up')
  expect([(await brief(folder, other)).exitCode, hasOrder(folder, 'S2-BUILD')]).toEqual([0, true])
})

test("an order for the same item goes out, and so does a successor's for another item on its path", async () => {
  const folder = shopOf(['src/a.ts'], ['src/a.ts'])
  await brief(folder, first)
  start(folder)
  expect((await brief(folder, { item: 'S1', job: 'fix' })).exitCode).toBe(0)

  // S1-BUILD-2 took the work of S1-BUILD up, and S2-BUILD takes it up from there.
  const line = shopOf(['src/a.ts'], ['src/a.ts'])
  await brief(line, first)
  start(line)
  line.running.delete('a1')
  expect((await brief(line, { ...first, after: 'S1-BUILD' })).exitCode).toBe(0)
  const [, successor = ''] = Object.values(agentFiles('a2', 'S1-BUILD-2', { state: 'ended', succeeds: 'S1-BUILD' }))
  line.files.set(`${shop}/agents/S1-BUILD-2.json`, successor)
  line.running.add('a1').add('a2')
  expect((await brief(line, other)).exitCode).toBe(1)
  line.running.delete('a2')
  expect((await brief(line, { ...other, after: 'S1-BUILD-2' })).exitCode).toBe(0)
})

test("a reviewer's and a runner's order goes out beside a writer on its path, and neither counts as a writer", async () => {
  for (const job of ['review-code', 'proof']) {
    const beside = shopOf(['src/a.ts'], ['src/a.ts'])
    await brief(beside, first)
    start(beside)
    expect([job, (await brief(beside, { item: 'S2', job })).exitCode]).toEqual([job, 0])
    const before = shopOf(['src/a.ts'], ['src/a.ts'])
    expect([job, (await brief(before, { item: 'S1', job })).exitCode]).toEqual([job, 0])
    expect([job, (await brief(before, other)).exitCode]).toEqual([job, 0])
  }
})

test("where another agent's order or its record cannot be read, the order is refused naming the file, and override passes it", async () => {
  for (const path of [briefFile(shop, 'S1-BUILD'), `${shop}/agents/S1-BUILD.json`]) {
    const folder = shopOf(['src/a.ts'], ['src/a.ts'])
    await brief(folder, first)
    start(folder)
    folder.running.clear()
    const read = (asked: string): Promise<string> =>
      asked === path
        ? Promise.reject(new Error(`EBUSY: resource busy or locked, open '${path}'`))
        : folder.$.fs.read(asked)
    const shut = { ...folder, $: { ...folder.$, fs: { ...folder.$.fs, read } } as unknown as EngineInterface }
    const { exitCode, text } = await brief(shut, other)
    expect([exitCode, text]).toEqual([1, expect.stringContaining(path)])
    folder.state.set('passOnce', 'the person agreed')
    expect((await brief(shut, other)).exitCode).toBe(0)
  }
})

test('an order is refused beside a writer that ended without landing, and goes out once that work is kept or gone', async () => {
  const folder = shopOf(['src/a.ts'], ['src/a.ts'])
  await brief(folder, first)
  start(folder)
  folder.running.clear()
  const tree = '/shop/.claude/worktrees/agent-a1'
  for (const [at, args] of [
    ['/shop', ['worktree', 'add', '-b', 'worktree-agent-a1', tree]],
    [tree, ['commit', '--allow-empty', '-m', 'Till']],
  ] as const) {
    expect([args, folder.git.run(at, args).exitCode]).toEqual([args, 0])
  }
  const { exitCode, text } = await brief(folder, other)
  expect([exitCode, text]).toEqual([1, expect.stringContaining('"S1-BUILD"')])

  const record = `${shop}/agents/S1-BUILD.json`
  const plain = folder.files.get(record) ?? ''
  folder.files.set(record, JSON.stringify({ ...(JSON.parse(plain) as object), keptAt: recorded.createdAt }))
  expect((await brief(folder, other)).exitCode).toBe(0)
  folder.files.delete(briefFile(shop, 'S2-BUILD'))
  folder.files.set(record, plain)

  expect(folder.git.run('/shop', ['merge', '--no-ff', '--no-edit', 'worktree-agent-a1']).exitCode).toBe(0)
  expect((await brief(folder, other)).exitCode).toBe(0)
})
