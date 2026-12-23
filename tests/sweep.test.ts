// What the sweep takes of ended sessions, and what it leaves.
import type { EngineInterface } from 'claude-code'
import { expect, test } from 'claude-code/testing'
import type { Ruling, Work } from '../mod/core/records.ts'
import { makeScope } from '../mod/events/session.ts'
import { sweep } from '../mod/io/sweep.ts'
import { storeTexts } from '../mod/text/store.ts'
import { sweepTexts } from '../mod/text/sweep.ts'
import { agentFiles, callOf, data, held, logged, makeCaller, me, recorded, run, withGit } from './caller.ts'
import type { Given } from './engine.ts'
import { makeGit } from './git.ts'

type Session = Work['sessions'][0]

const now = Date.UTC(2026, 0, 20, 3, 4, 5)
const day = 24 * 60 * 60 * 1000
/** A moment so many days before the sweep. */
const ago = (days: number, seconds = 0): string => new Date(now - days * day + seconds * 1000).toISOString()

const cache = '/home/ada/.cache/orchestra'
const settings = `${data}/my-settings.json`
const [first] = recorded.sessions
const sessionOf = (name: string, change: Partial<Session> = {}): Session =>
  ({ ...first, name, end: ago(8), ...change }) as Session
const workOf = (name: string, sessions: readonly Session[], change: Partial<Work> = {}) => ({
  [`${data}/${name}/work.json`]: JSON.stringify({ ...recorded, name, sessions, ...change }),
})
const holds = (work: string) => ({ [held]: JSON.stringify({ conversation: me, title: null, work }) })
const days = (value: number) => ({ [settings]: JSON.stringify({ keepWorkingFilesDays: value }) })
const rulingOf = (value: number, change: Partial<Ruling> = {}) =>
  JSON.stringify({
    number: 1,
    at: recorded.createdAt,
    session: 'till-1',
    answer: 'yes',
    options: [],
    reach: 'work',
    source: 'chat',
    sets: { keepWorkingFilesDays: value },
    ...change,
  }) + '\n'
const filesOf = (work: string, session: string) => ({
  [`${cache}/${work}/${session}/scratch/S1-BUILD/a.txt`]: 'a',
  [`${cache}/${work}/${session}/gate/b.txt`]: 'b',
})

const makeFolder = (files: Readonly<Record<string, string>>, links: Given['links'] = {}) =>
  makeCaller({ now, links, files })

async function sweepIn($: EngineInterface): Promise<readonly string[]> {
  return sweep($, { ...(await makeScope($, run)), ...callOf('begin', 'coordinator'), isTyped: false, notes: [] })
}

const standing = (files: ReadonlyMap<string, string>, work: string, session: string): boolean =>
  [...files.keys()].some((path) => path.startsWith(`${cache}/${work}/${session}/`))

const sweptAtIn = (files: ReadonlyMap<string, string>, work = 'shop'): (string | undefined)[] =>
  (JSON.parse(files.get(`${data}/${work}/work.json`) ?? '') as Work).sessions.map(({ sweptAt }) => sweptAt)

test('the files of a session go once its end lies the days back that count for its work', async () => {
  const cases: readonly (readonly [string, Partial<Session>, Readonly<Record<string, string>>, boolean])[] = [
    ['seven days to the second', { end: ago(7) }, {}, true],
    ['a second less', { end: ago(7, 1) }, {}, false],
    ['no end', { end: null }, {}, false],
    ['an end in the future, as after the clock was set back', { end: ago(-1) }, days(0), false],
    ['30 days set', { end: ago(7) }, days(30), false],
    ['ended this moment, 0 set', { end: ago(0) }, days(0), true],
    ["the work's own ruling", {}, { [`${data}/till/rulings.jsonl`]: rulingOf(30) }, false],
    ["the session's own", {}, { [`${data}/till/rulings.jsonl`]: rulingOf(30, { reach: 'session' }) }, false],
    [
      "another session's",
      {},
      { [`${data}/till/rulings.jsonl`]: rulingOf(30, { reach: 'session', session: 'till-2' }) },
      true,
    ],
    ['a ruling that cannot be read', {}, { [`${data}/till/rulings.jsonl`]: '{"number": 1,\n' }, false],
    ["the ruling of this folder's work", {}, { [`${data}/shop/rulings.jsonl`]: rulingOf(30) }, true],
  ]
  for (const [name, session, more, goes] of cases) {
    const { $, files } = makeFolder({
      ...holds('shop'),
      ...workOf('shop', [sessionOf('shop-1', { end: null })]),
      // A work of another folder is swept from here too.
      ...workOf('till', [sessionOf('till-1', session)], { workspace: '/till' }),
      ...filesOf('till', 'till-1'),
      ...more,
    })
    expect([name, await sweepIn($), standing(files, 'till', 'till-1')]).toEqual([name, [], !goes])
  }
})

test('the record notes the date once the folder is gone, and the log of the open work holds one line', async () => {
  const shop = [sessionOf('shop-1'), sessionOf('shop-2'), sessionOf('shop-3', { end: null })]
  // Of the second only the date is missing, as after a kill between the two.
  const given = { ...workOf('shop', shop), ...filesOf('shop', 'shop-1') }
  const { $, files, ...engine } = makeFolder({ ...given, ...holds('shop') })
  const path = `${data}/shop/work.json`
  const old = JSON.parse(files.get(path) ?? '') as Work & { sessions: object[] }
  files.set(path, JSON.stringify({ ...old, later: 1, sessions: old.sessions.map((one) => ({ ...one, later: 2 })) }))
  expect(await sweepIn($)).toEqual([])
  const [one, two, open] = sweptAtIn(files)
  expect([Date.parse(one ?? ''), Date.parse(two ?? ''), open]).toEqual([now, now, undefined])
  const read = JSON.parse(files.get(path) ?? '') as typeof old & { later: number }
  expect([read.later, read.sessions[0]]).toEqual([1, { ...shop[0], later: 2, sweptAt: one }])
  expect(logged({ files })).toEqual(['swept'])
  expect(files.get(`${data}/shop/log/0001.jsonl`)).toContain('"sessions":["shop-1"],"branches":[]')

  engine.steps.length = 0
  expect([await sweepIn($), engine.steps]).toEqual([[], []])

  // Where no work is open here there is no log to write into.
  const without = makeFolder(given)
  await sweepIn(without.$)
  expect([standing(without.files, 'shop', 'shop-1'), logged(without)]).toEqual([false, []])
})

test('a link goes and what it leads to stays', async () => {
  const mine = { '/mine/c.txt': 'c' }
  const links = { [`${cache}/shop/shop-1/scratch/S1-BUILD/out`]: '/mine' }
  const folder = makeFolder({ ...workOf('shop', [sessionOf('shop-1')]), ...filesOf('shop', 'shop-1'), ...mine }, links)
  expect(await sweepIn(folder.$)).toEqual([])
  expect(standing(folder.files, 'shop', 'shop-1')).toBe(false)
  expect([...folder.links.keys()]).toEqual([])
  expect([...folder.files.keys()].filter((path) => path.startsWith('/mine/'))).toEqual(Object.keys(mine))
  expect(sweptAtIn(folder.files)).not.toEqual([undefined])
})

test('a file that is held is named and the date waits, and the next sweep takes what a cut deletion left', async () => {
  const { $, files } = makeFolder({ ...workOf('shop', [sessionOf('shop-1')]), ...filesOf('shop', 'shop-1') })
  const path = `${cache}/shop/shop-1/gate/b.txt`
  const remove = (one: string) =>
    one === path ? Promise.reject(new Error(`$.fs.remove(${one}) failed: EBUSY`)) : $.fs.remove(one)
  const said = await sweepIn({ ...$, fs: { ...$.fs, remove } } as unknown as EngineInterface)
  const file = { path, line: null, cause: 'held', reason: storeTexts.heldOrBarred('EBUSY') } as const
  expect(said).toEqual([sweepTexts.stayed('shop-1', [file])])
  expect([[...files.keys()].filter((one) => one.startsWith(cache)), sweptAtIn(files)]).toEqual([[path], [undefined]])
  expect([await sweepIn($), standing(files, 'shop', 'shop-1'), sweptAtIn(files).length]).toEqual([[], false, 1])
})

/** The folder `/shop` on `main`, with a branch of an agent's for each name, one commit ahead, discarded in that session. */
function makeShop(sessions: readonly Session[], discards: Readonly<Record<string, readonly [string, string]>>) {
  const engine = makeFolder({ ...holds('shop'), ...workOf('shop', sessions) })
  const made = makeGit(engine.files)
  const git = (...args: string[]): void => {
    const { exitCode, stderr } = made.run('/shop', args)
    if (exitCode !== 0) throw new Error(`git ${args.join(' ')}: ${stderr}`)
  }
  git('init', '-b', 'main')
  git('add', '-A')
  git('commit', '-m', 'first')
  const branchOf = (id: string): string => `worktree-agent-${id}`
  const grow = (id: string): void => {
    git('switch', branchOf(id))
    git('commit', '--allow-empty', '-m', id)
    git('switch', 'main')
  }
  const lines = Object.entries(discards).map(([id, [session, at]]) => {
    git('switch', '-c', branchOf(id), 'main')
    grow(id)
    const branches = [{ branch: branchOf(id), tip: made.commitOf(branchOf(id)) }]
    return JSON.stringify({ at, kind: 'discarded', session, conversation: me, agent: id, branches, reason: 'no' })
  })
  engine.files.set(`${data}/shop/log/0001.jsonl`, `${lines.join('\n')}\n`)
  const left = (): string[] => Object.keys(discards).filter((id) => made.commitOf(branchOf(id)) !== null)
  return { ...withGit(engine, made), made, git, grow, left, branchOf }
}

test('a branch of discarded work goes as old as the files do, where it still ends there and belongs to this folder', async () => {
  const shop = makeShop(
    [
      sessionOf('shop-1', { sweptAt: ago(1) }),
      sessionOf('shop-2', { end: ago(1) }),
      sessionOf('shop-3', { end: null }),
    ],
    {
      old: ['shop-1', ago(9)],
      moved: ['shop-1', ago(9)],
      checkedOut: ['shop-1', ago(9)],
      ofEndedYesterday: ['shop-2', ago(9)],
      ofOpen: ['shop-3', ago(9)],
      // Between two sessions the line bears the name of the one before.
      discardedToday: ['shop-1', ago(0)],
    },
  )
  shop.grow('moved')
  shop.git('worktree', 'add', '/other', shop.branchOf('checkedOut'))
  // Nobody decided against this one, and the next is another folder's, whose repository has a branch of that name.
  shop.git('switch', '-c', 'worktree-agent-unlanded', 'main')
  shop.git('switch', '-c', 'worktree-agent-till', 'main')
  shop.git('switch', 'main')
  const tip = shop.made.commitOf('main')
  const branches = [{ branch: 'worktree-agent-till', tip }]
  const line = { at: ago(9), kind: 'discarded', session: 'till-1', conversation: me, agent: 'till', branches }
  shop.files.set(`${data}/till/log/0001.jsonl`, `${JSON.stringify({ ...line, reason: 'no' })}\n`)
  // Its session's branch is one that `main` holds, too.
  const elsewhere = sessionOf('till-1', { branch: 'till-1', base: 'main', isBranchOurs: true })
  shop.git('switch', '-c', 'till-1', 'main')
  shop.git('switch', 'main')
  for (const [path, text] of Object.entries(workOf('till', [elsewhere], { workspace: '/till' }))) {
    shop.files.set(path, text)
  }
  shop.files.set(settings, '{"keepWorkingFilesDays": 3')
  await sweepIn(shop.$)
  expect(shop.left()).toContain('old')

  shop.files.delete(settings)
  await sweepIn(shop.$)
  const kept = ['moved', 'checkedOut', 'ofEndedYesterday', 'ofOpen', 'discardedToday']
  expect(shop.left()).toEqual(kept)
  expect(shop.files.get(`${data}/shop/log/0001.jsonl`)).toContain('"branches":["worktree-agent-old"]}')

  shop.files.set(settings, JSON.stringify({ keepWorkingFilesDays: 0 }))
  await sweepIn(shop.$)
  expect(shop.left()).toEqual(['moved', 'checkedOut', 'ofOpen'])
  for (const name of ['worktree-agent-unlanded', 'worktree-agent-till', 'till-1']) {
    expect([name, shop.made.commitOf(name)]).toEqual([name, tip])
  }
})

test('a branch of discarded work stays where the person said to keep it since, and goes where they had said so before', async () => {
  const shop = makeShop([sessionOf('shop-1')], {
    keptSince: ['shop-1', ago(9)],
    keptBefore: ['shop-1', ago(9)],
    unreadable: ['shop-1', ago(9)],
  })
  const write = (id: string, change: object): void => {
    for (const [path, text] of Object.entries(agentFiles(id, id, { state: 'reported', ...change }))) {
      shop.files.set(path, text)
    }
  }
  write('keptSince', { keptAt: ago(8) })
  write('keptBefore', { keptAt: ago(10) })
  shop.files.set(`${data}/shop/agents/unreadable.json`, '{')
  await sweepIn(shop.$)
  expect(shop.left()).toEqual(['keptSince', 'unreadable'])
})

test('nothing goes while the settings cannot be read, and what belongs to a tree stays while git lists it', async () => {
  const shop = makeShop([sessionOf('shop-1')], { a1: ['shop-1', ago(9)] })
  const tree = '/shop/.claude/worktrees/agent-a1'
  shop.git('worktree', 'add', tree, shop.branchOf('a1'))
  const folder = `${cache}/shop/shop-1`
  const list = `${folder}/scratch/agent-a1/set-up.json`
  const other = `${folder}/scratch/agent-a2/set-up.json`
  // Of two stages one still has its tree, and another session has one of the closed one's name.
  const change = `${folder}/review/whole-1/change.diff`
  const closed = `${folder}/review/whole-2/change.diff`
  for (const path of ['shop-1/review/whole-1', 'shop-2/review/whole-2']) {
    shop.git('worktree', 'add', '--detach', `${cache}/shop/${path}/tree`)
  }
  for (const path of [list, other, change, closed, ...Object.keys(filesOf('shop', 'shop-1'))]) shop.files.set(path, '{}')
  const below = (): string[] =>
    [...shop.files.keys()].filter((path) => path.startsWith(folder) && !path.includes('/tree/'))
  for (const text of ['{"keepWorkingFilesDays": 3', '{"keepWorkingFilesDays": -1}']) {
    shop.files.set(settings, text)
    expect([text, await sweepIn(shop.$), below().length]).toEqual([text, [], 6])
  }
  shop.files.delete(settings)

  // Git may list the tree, so the list stays while git cannot be asked.
  const process = { run: () => Promise.reject(new Error('$.process.run(git) failed to start: ENOENT')) }
  await sweepIn({ ...shop.$, process } as unknown as EngineInterface)
  const both = [[list, other, change, closed].sort(), [undefined]]
  expect([below().sort(), sweptAtIn(shop.files)]).toEqual(both)
  // So it does while the project's drive is away, or where its folder cannot be listed for a moment.
  const { fs } = shop.$
  const exists = (path: string) => (path.startsWith('/shop') ? Promise.resolve(false) : fs.exists(path))
  expect(await sweepIn({ ...shop.$, fs: { ...fs, exists } })).toEqual([])
  expect([below().sort(), sweptAtIn(shop.files)]).toEqual(both)
  const scratch = `${folder}/scratch`
  let isShut = true
  const listOf = (path: string) => {
    if (path !== scratch || !isShut) return fs.list(path)
    isShut = false
    return Promise.reject(new Error(`EACCES: ${path}: EACCES`))
  }
  expect(await sweepIn({ ...shop.$, fs: { ...fs, list: listOf } } as unknown as EngineInterface)).toEqual([
    expect.stringContaining(scratch),
  ])
  expect([below().sort(), sweptAtIn(shop.files)]).toEqual(both)
  await sweepIn(shop.$)
  expect([below().sort(), sweptAtIn(shop.files)]).toEqual([[change, list], [undefined]])

  for (const one of [tree, `${folder}/review/whole-1/tree`]) shop.git('worktree', 'remove', one)
  await sweepIn(shop.$)
  expect([below(), sweptAtIn(shop.files).map((at) => at === undefined)]).toEqual([[], [false]])
})

test('a sweep that has taken long leaves the next session to the next sweep', async () => {
  const names = ['shop-1', 'shop-2']
  const { $, files } = makeFolder({
    ...workOf(
      'shop',
      names.map((name) => sessionOf(name)),
    ),
    ...filesOf('shop', 'shop-1'),
    ...filesOf('shop', 'shop-2'),
  })
  const remove = async (path: string) => {
    await $.clock.sleep(6000)
    return $.fs.remove(path)
  }
  await sweepIn({ ...$, fs: { ...$.fs, remove } } as unknown as EngineInterface)
  expect(names.filter((name) => standing(files, 'shop', name))).toEqual(['shop-2'])
  await sweepIn($)
  expect(names.filter((name) => standing(files, 'shop', name))).toEqual([])
})

test('a server that does not answer is asked for the sessions that ended last and not for all in one sweep', async () => {
  const names = ['shop-1', 'shop-2', 'shop-3', 'shop-4', 'shop-5']
  const swept = { base: 'main', isBranchOurs: true, sweptAt: ago(1) }
  const shop = makeShop(
    names.map((name, index) => sessionOf(name, { ...swept, branch: name, end: ago(20 - index) })),
    {},
  )
  for (const name of names) shop.git('switch', '-c', name, 'main')
  shop.git('switch', 'main')
  shop.git('remote', 'add', 'origin', '../origin.git')
  const asked: string[] = []
  const process = {
    run: async (...[args, init]: Parameters<typeof shop.$.process.run>) => {
      if (args[0] !== 'gh') return shop.$.process.run(args, init)
      asked.push(args[3] ?? '')
      await shop.$.clock.sleep(5000)
      throw new Error('$.process.run(gh) timed out')
    },
  }
  await sweepIn({ ...shop.$, process } as unknown as EngineInterface)
  expect(asked).toEqual(['shop-5', 'shop-4', 'shop-3'])
})
