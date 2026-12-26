// What a start says of what was left behind: the project's waiting list, the trees nobody decided on, and the lines that
// stand for an operation that broke.
import type { EngineInterface } from 'claude-code'
import { expect, test } from 'claude-code/testing'
import { keyOf } from '../mod/core/paths.ts'
import type { Helper } from '../mod/core/records.ts'
import type { Answer, JsonObject } from '../mod/core/types.ts'
import { answerCall } from '../mod/ops/do.ts'
import { makeRegistry } from '../mod/ops/registry.ts'
import { type Asked, startLeftTexts } from '../mod/text/start-left.ts'
import { statusTexts } from '../mod/text/status.ts'
import { noteByHand } from '../mod/text/work.ts'
import { agentFiles, callOf, data, held, inProject, makeCaller, recorded, run } from './caller.ts'

const day = 24 * 60 * 60 * 1000
const now = Date.UTC(2026, 0, 12)
const ago = (ms: number): string => new Date(now - ms).toISOString()

const begins =
  ($: EngineInterface) =>
  (input: JsonObject = {}, operation = 'begin'): Promise<Answer> =>
    answerCall($, makeRegistry($), callOf(operation, 'person', input), { ...run })

test('a start lists what ended works left open in the project, in a linked worktree too, and says nothing of an empty list', async () => {
  const entry = { id: 'L-1', at: recorded.createdAt, work: 'old', movedAt: recorded.createdAt }
  const step = { ...entry, kind: 'step', text: 'Ask for the logo', holder: 'person' }
  const fault = { ...entry, id: 'L-2', kind: 'upstream', text: 'It drops a row', holder: 'https://example.com/lib/issues/3' }
  const cases: readonly (readonly [string, string, JsonObject])[] = [
    ['/left', '/left', {}],
    ['/left', '/trees/left', { new: true }],
  ]
  for (const [main, folder, input] of cases) {
    const list = `${data}/waiting/${await keyOf(main)}`
    const files = {
      [`${main}/a.txt`]: '',
      [`${list}/old-L-1.json`]: JSON.stringify(step),
      [`${list}/old-L-2.json`]: JSON.stringify(fault),
      [`${list}/cut.json`]: '{"cut',
    }
    const { $, made, files: standing } = inProject(makeCaller({ root: folder, files }), main)
    if (folder !== main) made.run(main, ['worktree', 'add', '-b', 'till', folder])
    const call = begins({ ...$, agent: { list: () => Promise.resolve([]) } } as unknown as EngineInterface)
    const { text } = await call(input)
    const [, block = ''] = text.split(`${startLeftTexts.waits}\n`)
    expect([folder, block.split('\n\n')[0]?.split('\n')]).toEqual([
      folder,
      [...[step, fault].map(statusTexts.leftEntry), statusTexts.isShort, statusTexts.forPerson],
    ])
    expect([folder, text]).toEqual([folder, expect.stringContaining(`- ${list}/cut.json`)])

    for (const path of [...standing.keys()]) if (path.startsWith(list)) standing.delete(path)
    expect((await call(input)).text).not.toContain(startLeftTexts.waits)
  }
})

test('what a work left as it is stands apart from what waits, for Claude alone, and many as a number', async () => {
  const list = `${data}/waiting/${await keyOf('/left')}`
  const blocksWith = async (count: number, isWaiting = true): Promise<readonly (readonly string[])[]> => {
    const all = Array.from({ length: count + 1 }, (_, index) => {
      const entry = { id: `L-${String(index + 1)}`, at: recorded.createdAt, work: 'old', movedAt: recorded.createdAt }
      const found = { ...entry, kind: 'finding', text: `Fault ${String(index)}` }
      if (index === 0) return { ...entry, kind: 'step', text: 'Ask for the logo', holder: 'person' }
      return index === 1 ? { ...found, holder: 'nobody', from: 'S1-BUILD 1 B1' } : { ...found, holder: 'person', ruling: 2 }
    })
    const entries = isWaiting ? all : all.slice(1)
    const files = Object.fromEntries(entries.map((one) => [`${list}/old-${one.id}.json`, JSON.stringify(one)]))
    const { $ } = inProject(makeCaller({ root: '/left', files: { '/left/a.txt': '', ...files } }), '/left')
    const { text } = await begins({ ...$, agent: { list: () => Promise.resolve([]) } } as unknown as EngineInterface)()
    return text.split('\n\n').filter((block) => /Fault|logo|things as they are/.test(block)).map((block) => block.split('\n'))
  }
  const waits = [startLeftTexts.waits, '- old-L-1: "Ask for the logo" (step, waits for you, left by the work old)', statusTexts.isShort, statusTexts.forPerson]
  const left = [
    startLeftTexts.letStand,
    '- old-L-2: "Fault 1" (finding, left as it is by Claude, since it lies outside what you asked for, left by the work old)',
    '- old-L-3: "Fault 2" (finding, left as it is, as you decided, left by the work old)',
  ]
  expect(await blocksWith(2)).toEqual([waits, left])
  expect(await blocksWith(2, false)).toEqual([left])
  expect(await blocksWith(6)).toEqual([waits, [startLeftTexts.manyLetStand(6)]])
})

const [first] = recorded.sessions
const branchOf = (id: string): string => `worktree-agent-${id}`
const treeOf = (id: string): string => `/shop/.claude/worktrees/agent-${id}`

/** The folder of three works: one between two sessions, one whose session has not ended, and one that has ended. */
function shop() {
  const cut = { branch: 'shop-1', base: 'main' }
  const works = [
    { name: 'shop', sessions: [{ ...first, name: 'shop-1', ...cut, end: ago(60_000) }] },
    { name: 'till', sessions: [{ ...first, name: 'till-1' }] },
    { name: 'old', end: { at: ago(9 * day), how: 'done' }, sessions: [{ ...first, name: 'old-1', end: ago(9 * day) }] },
  ]
  // The conversation that ended the session of `shop` wrote its last line a minute ago.
  const line = { at: ago(60_000), kind: 'ended', session: 'shop-1', conversation: 'other' }
  const files = Object.fromEntries([
    ...works.map((work) => [`${data}/${work.name}/work.json`, JSON.stringify({ ...recorded, ...work })] as const),
    [held, JSON.stringify({ conversation: 'other', title: null, work: 'shop' })],
    [`${data}/shop/log/0001.jsonl`, `${JSON.stringify(line)}\n`],
  ])
  const engine = inProject(makeCaller({ files, now }))
  const { made, files: standing } = engine
  const git = (folder: string, ...args: readonly string[]): void => {
    expect([args, made.run(folder, args).exitCode]).toEqual([args, 0])
  }
  standing.set('/shop/.git/info/exclude', '.claude/worktrees/\n')
  git('/shop', 'switch', '-c', 'shop-1')
  git('/shop', 'switch', 'main')
  const running: string[] = []
  const list = () => Promise.resolve(running.map((id) => ({ id, type: 'orchestra:writer', status: 'running' })))
  return {
    ...engine,
    running,
    call: begins({ ...engine.$, agent: { list } } as unknown as EngineInterface),
    /** An agent of a work that has ended, whose tree holds a commit of its own from that many days ago. */
    add: (id: string, work: string, days: number, name: string, change: Partial<Helper> = {}): string => {
      git('/shop', 'worktree', 'add', '-b', branchOf(id), treeOf(id), 'shop-1')
      made.clock.now = now - days * day
      standing.set(`${treeOf(id)}/${id}.ts`, 'new\n')
      git(treeOf(id), 'add', '-A')
      git(treeOf(id), 'commit', '-m', id)
      const record = { state: 'reported', session: `${work}-1`, ...change } as const
      for (const [path, text] of Object.entries(agentFiles(id, name, record))) {
        standing.set(path.replace('/shop/', `/${work}/`), text.replace('"work":"shop"', `"work":"${work}"`))
      }
      return made.commitOf(branchOf(id)) ?? ''
    },
  }
}

test('a start asks once about each tree of an ended session, the oldest first, with the answers there are', async () => {
  const { call, add, running, asked: questions, files } = shop()
  const lineOf = (id: string, days: number, commit: string, change: Partial<Asked> = {}): string =>
    startLeftTexts.asked({
      agent: 'S1-BUILD',
      tree: treeOf(id),
      branch: branchOf(id),
      commit,
      age: days * 24 * 60,
      isUncommitted: false,
      endedWork: null,
      mayLand: true,
      ...change,
    })
  const writer = lineOf('a1', 2, add('a1', 'shop', 2, 'S1-BUILD'))
  const runner = lineOf('a2', 5, add('a2', 'shop', 5, 'S2-PROOF', { type: 'orchestra:runner' }), {
    agent: 'S2-PROOF',
    mayLand: false,
  })
  const old = lineOf('a3', 3, add('a3', 'old', 3, 'S1-BUILD'), { endedWork: 'old', mayLand: false })
  add('a4', 'shop', 6, 'S4-BUILD')
  running.push('a4')
  add('a5', 'shop', 7, 'S5-BUILD', { keptAt: ago(day) })
  // A session that has not ended: its agents get successors where it is gone on with, and `status` names them elsewhere.
  add('a6', 'till', 8, 'S6-BUILD', { state: 'stopped' })
  const blocksIn = ({ text }: Answer): readonly string[] =>
    text.split('\n\n').filter((block) => block.startsWith(startLeftTexts.ask))

  // Two works wait, so none is taken, and the start that takes one asks. So it is where neither has a session open.
  const till = `${data}/till/work.json`
  const open = files.get(till) ?? ''
  for (const record of [open.replace('"end":null,"way"', `"end":"${ago(day)}","way"`), open]) {
    files.set(till, record)
    expect(blocksIn(await call())).toEqual([[startLeftTexts.ask, old, startLeftTexts.onceTaken].join('\n')])
  }
  expect(blocksIn(await call({ work: 'shop' }))).toEqual([[startLeftTexts.ask, runner, old, writer].join('\n')])
  // The other conversation's session has ended, so its fresh log asks nothing.
  expect(questions).toEqual([])
  expect(blocksIn(await call({ work: 'till' }))).toEqual([])

  expect((await call({ agent: 'S1-BUILD', work: 'old', keep: true }, 'discard')).exitCode).toBe(0)
  expect(blocksIn(await call({ work: 'shop' }))).toEqual([[startLeftTexts.ask, runner, writer].join('\n')])
  expect(files.has(`${treeOf('a3')}/a3.ts`)).toBe(true)
})

test('the recipe of each operation that enters a ruling, a ledger entry or a note closes with its line for byhand.md', () => {
  // They enter no ruling, no entry of the ledger and no note.
  const others = ['override', 'unchecked']
  const without = makeRegistry(makeCaller().$)
    .operations.filter(({ name, changes }) => changes === 'the work' && !others.includes(name))
    .filter(({ byHand }) => byHand.at(-1) !== noteByHand)
  expect(without.map(({ name }) => name)).toEqual([])
})
