// What a start says of what was left behind: the project's waiting list, the copies agents left, and the lines that
// stand for an operation that broke.
import type { EngineInterface } from 'claude-code'
import { expect, test } from 'claude-code/testing'
import { keyOf } from '../mod/core/paths.ts'
import type { Helper } from '../mod/core/records.ts'
import type { Answer, JsonObject } from '../mod/core/types.ts'
import { answerCall } from '../mod/ops/do.ts'
import { makeRegistry } from '../mod/ops/registry.ts'
import { startLeftTexts } from '../mod/text/start-left.ts'
import { statusTexts } from '../mod/text/status.ts'
import { noteByHand } from '../mod/text/work.ts'
import { agentFiles, callOf, data, inProject, makeCaller, recorded, run } from './caller.ts'
import { plannedWork } from './planned-work.ts'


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

test('of many findings that an earlier version left the first important ones are named, and what is about orchestra is a number', async () => {
  const list = `${data}/waiting/${await keyOf('/left')}`
  const entry = (id: number, more: object) => ({ id: `L-${String(id)}`, at: recorded.createdAt, work: 'old', movedAt: recorded.createdAt, ...more })
  const found = (id: number, holder: string, weight?: string) =>
    entry(id, { kind: 'finding', text: `Fault ${String(id)} (src/a.ts :: total)`, holder, ...(weight === undefined ? {} : { class: weight }) })
  const said = async (...entries: readonly object[]): Promise<readonly string[]> => {
    const files = Object.fromEntries(entries.map((one, index) => [`${list}/old-L-${String(index)}.json`, JSON.stringify(one)]))
    const { $ } = inProject(makeCaller({ root: '/left', files: { '/left/a.txt': '', ...files } }), '/left')
    const { text } = await begins({ ...$, agent: { list: () => Promise.resolve([]) } } as unknown as EngineInterface)()
    return text.split(`${startLeftTexts.waits}\n`)[1]?.split(`\n${statusTexts.isShort}`)[0]?.split('\n') ?? []
  }
  const many = 'findings of agents are still open, and some may be about the same fault. Nobody works on them now: if you want some repaired, type `/orchestra:start` and say which.'
  const step = entry(1, { kind: 'step', text: 'Ask for the logo', holder: 'person' })
  const theirs = Array.from({ length: 9 }, (_, index) => found(index + 2, 'person', index < 2 ? 'minor' : 'important'))
  expect(await said(step, ...theirs)).toEqual([
    '- old-L-1: "Ask for the logo" (step, waits for you, left by the work old)',
    `- 9 ${many} 7 of them are rated important, and all of these matter equally. Here are the 5 that were found first:`,
    ...[4, 5, 6, 7, 8].map((id) => `  - Fault ${String(id)}.`),
    '  The remaining 2 are not rated important.',
  ])
  // What nobody has weighed may matter, so it stands by itself, and it does not make five others many.
  const claudes = Array.from({ length: 5 }, (_, index) => found(index + 2, 'coordinator', 'minor'))
  expect(await said(...claudes, found(7, 'coordinator'))).toHaveLength(6)
  expect(await said(...claudes, found(7, 'coordinator'), found(8, 'coordinator', 'minor'))).toEqual([
    expect.stringContaining('- old-L-7: "Fault 7'),
    `- 6 ${many} None of them is rated important.`,
  ])
  // The one that says so names what else is about orchestra, but for one that matters.
  const report = entry(9, { kind: 'finding', text: "One to report, faults of orchestra's own: the picture is grey (L-2), as beside (L-3)", holder: 'coordinator' })
  expect(await said(found(2, 'coordinator', 'minor'), found(3, 'coordinator', 'important'), report)).toEqual([
    expect.stringContaining('- old-L-3: "Fault 3'),
    expect.stringMatching(/^- 2 notes are about orchestra itself and not about your project\. Nothing of that was sent/),
  ])
})

const branchOf = (id: string): string => `worktree-agent-${id}`
const treeOf = (id: string): string => `/shop/.claude/worktrees/agent-${id}`

/** The folder of a work that ended before, with git. */
function shop() {
  const [first] = recorded.sessions
  const work = { ...recorded, name: 'old', end: { at: recorded.createdAt, how: 'done' }, sessions: [{ ...first, name: 'old-1', end: recorded.createdAt }] }
  const engine = inProject(makeCaller({ files: { [`${data}/old/work.json`]: JSON.stringify(work) } }))
  engine.files.set('/shop/.git/info/exclude', '.claude/worktrees/\n')
  const git = (folder: string, ...args: readonly string[]): void => {
    expect([args, engine.made.run(folder, args).exitCode]).toEqual([args, 0])
  }
  const blocks = async (): Promise<readonly string[]> => {
    const { text } = await begins({ ...engine.$, agent: { list: () => Promise.resolve([]) } } as unknown as EngineInterface)()
    return text.split('\n\n').filter((block) => block.startsWith(startLeftTexts.copies))
  }
  return {
    ...engine,
    git,
    blocks,
    /** An agent of the work, as an earlier version sent out one that built, with a file in no commit. */
    add: (id: string, name: string, change: Partial<Helper> = {}): void => {
      git('/shop', 'worktree', 'add', '-b', branchOf(id), treeOf(id), 'main')
      engine.files.set(`${treeOf(id)}/own.ts`, 'new\n')
      const record = { type: 'orchestra:writer', job: 'build', state: 'reported', session: 'old-1', ...change } as const
      for (const [path, text] of Object.entries(agentFiles(id, name, record))) {
        engine.files.set(path.replace('/shop/agents/', '/old/agents/'), text.replace('"work":"shop"', '"work":"old"'))
      }
    },
  }
}

test('what agents of ended works left stays, and a start names it once with its place', async () => {
  const { add, blocks, files, git, made } = shop()
  add('a1', 'S1-BUILD')
  // Not seen to end, as after a kill.
  add('a2', 'S2-BUILD', { state: 'running' })
  // A copy whose removal broke off.
  add('a3', 'CHECK', { job: 'check' })
  // The person had an earlier version keep it, and knows of it.
  add('a4', 'S4-BUILD', { keptAt: recorded.createdAt })
  add('a5', 'S5-BUILD')
  files.delete(`${treeOf('a5')}/own.ts`)
  git('/shop', 'worktree', 'remove', treeOf('a5'))
  // Of this one an earlier version kept what stood on no branch, and of the last nothing stands.
  for (const id of ['a6', 'a7']) {
    add(id, `S${id.slice(1)}-BUILD`)
    files.delete(`${treeOf(id)}/own.ts`)
    git('/shop', 'worktree', 'remove', treeOf(id))
    git('/shop', 'branch', '-D', branchOf(id))
  }
  git('/shop', 'switch', '-c', `${branchOf('a6')}-detached`)
  git('/shop', 'switch', 'main')
  const line = (name: string, id: string, hasTree = true, branch = branchOf(id)): string => startLeftTexts.copy('old', name, hasTree ? treeOf(id) : null, [branch])
  const before = new Map(files)
  expect((await blocks()).flatMap((block) => block.split('\n').slice(1)).sort()).toEqual(
    [line('S1-BUILD', 'a1'), line('S2-BUILD', 'a2'), line('CHECK', 'a3'), line('S5-BUILD', 'a5', false), line('S6-BUILD', 'a6', false, `${branchOf('a6')}-detached`)].sort(),
  )
  expect(await blocks()).toEqual([])
  for (const id of ['a1', 'a2', 'a3', 'a4']) expect([id, files.get(`${treeOf(id)}/own.ts`)]).toEqual([id, 'new\n'])
  for (const id of ['a1', 'a5']) expect([id, made.commitOf(branchOf(id)) === null]).toEqual([id, false])
  // Beside the note on having told of them nothing changes.
  const changed = [...files].filter(([path, text]) => before.get(path) !== text).map(([path]) => path.split('/').at(-1))
  expect(changed.sort()).toEqual(['CHECK.json', 'S1-BUILD.json', 'S2-BUILD.json', 'S5-BUILD.json', 'S6-BUILD.json'])
})

test('a start that ends a work of an earlier version names the copy of the agent that built it, which stays', async () => {
  const engine = inProject(makeCaller({ files: plannedWork }))
  const id = 'a-S2-BUILD'
  engine.files.set('/shop/.git/info/exclude', '.claude/worktrees/\n')
  expect(engine.made.run('/shop', ['worktree', 'add', '-b', branchOf(id), treeOf(id), 'main']).exitCode).toBe(0)
  engine.files.set(`${treeOf(id)}/print.ts`, 'half done\n')
  const call = begins({ ...engine.$, agent: { list: () => Promise.resolve([]) } } as unknown as EngineInterface)
  const said = startLeftTexts.copy('shop', 'S2-BUILD', treeOf(id), [branchOf(id)])
  expect([(await call()).text.includes(said), (await call()).text.includes(said)]).toEqual([true, false])
  expect(engine.files.get(`${treeOf(id)}/print.ts`)).toBe('half done\n')
  expect(engine.made.commitOf(branchOf(id))).not.toBe(null)
})

test('the recipe of each operation that enters a ruling, a ledger entry or a note closes with its line for byhand.md', () => {
  // They enter no ruling, no entry of the ledger and no note.
  const others = ['override']
  const without = makeRegistry(makeCaller().$)
    .operations.filter(({ name, changes }) => changes === 'the work' && !others.includes(name))
    .filter(({ byHand }) => byHand.at(-1) !== noteByHand)
  expect(without.map(({ name }) => name)).toEqual([])
})
