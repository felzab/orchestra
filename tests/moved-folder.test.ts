// The works whose folder is gone: which of them a start offers, and how one comes to the folder the person is in.
import type { EngineInterface } from 'claude-code'
import { expect, test } from 'claude-code/testing'
import { keyOf } from '../mod/core/paths.ts'
import type { Work } from '../mod/core/records.ts'
import type { Answer, JsonObject } from '../mod/core/types.ts'
import { lastDayOf } from '../mod/io/moved-folder.ts'
import { answerCall } from '../mod/ops/do.ts'
import { makeRegistry } from '../mod/ops/registry.ts'
import { movedFolderTexts } from '../mod/text/moved-folder.ts'
import { workTexts } from '../mod/text/work.ts'
import type { Given } from './engine.ts'
import { loadLimit } from './engine.ts'
import { agentFiles, callOf, data, held, inProject, makeCaller, recorded, run } from './caller.ts'

const at = recorded.createdAt
const [session] = recorded.sessions
if (session === undefined) throw new Error('the made-up work has no session')

const workOf = (name: string, workspace: string, change: Partial<Work> = {}): Work => ({
  ...recorded,
  name,
  workspace,
  sessions: [{ ...session, name: `${name}-1`, end: at }],
  ...change,
})
const lastOn = (day: string): Partial<Work> => ({ sessions: [{ ...session, end: `${day}T03:04:05+00:00` }] })
const ended: Partial<Work> = { end: { at, how: 'done' } }
const recordsOf = (works: readonly Work[]): Record<string, string> =>
  Object.fromEntries(works.map((work) => [`${data}/${work.name}/work.json`, JSON.stringify(work)]))

/** The project in `/shop`. The person types there, or in its worktree `folder`. `more` replaces calls of `$`. */
function shopWith(given: Given, more: (plain: EngineInterface) => object = () => ({}), folder = '/shop') {
  const engine = inProject(makeCaller(given))
  if (folder !== '/shop') engine.made.run('/shop', ['worktree', 'add', '-b', 'till', folder])
  const session = { ...engine.$.session, root: () => Promise.resolve(folder) }
  const plain = { ...engine.$, session, agent: { list: () => Promise.resolve([]) } } as unknown as EngineInterface
  const $ = { ...plain, ...more(plain) }
  const begin = (input: JsonObject = {}): Promise<Answer> =>
    answerCall($, makeRegistry($), callOf('begin', 'person', input), { ...run })
  return { ...engine, begin }
}

test('a start without words offers each unfinished work whose folder is gone, the ones of this project first, and one with words none', async () => {
  const remote = 'https://example.com/ada/shop.git'
  const near = workOf('near', '/gone/shop', { remote, ...lastOn('2026-01-03') })
  const nearer = workOf('nearer', '/gone/shop-2', { remote, ...lastOn('2026-01-04') })
  const far = workOf('far', '/gone/till', lastOn('2026-01-05'))
  // A link at the old place leads here, as the old spelling does after a rename in upper and lower case alone.
  const linked = workOf('linked', '/was/shop', lastOn('2026-01-04'))
  const others = [
    workOf('over', '/gone/shop', { remote, ...ended }),
    workOf('second', '/second/shop', { remote }),
    // On a drive that does not answer.
    workOf('shut', '/shut/shop', { remote }),
  ]
  const files = { ...recordsOf([linked, far, near, nearer, ...others]), '/second/shop/a.txt': '' }
  const { begin, made, steps } = shopWith({ files, links: { '/was/shop': '/shop' } }, ({ fs }) => ({
    fs: {
      ...fs,
      stat: ((path, options) =>
        path === '/shut/shop'
          ? Promise.reject(new Error(`$.fs.stat(${path}) failed: EIO`))
          : fs.stat(path, options)) as EngineInterface['fs']['stat'],
    },
  }))
  made.run('/shop', ['remote', 'add', 'origin', remote])

  const { text, exitCode } = await begin()
  expect(exitCode).toBe(0)
  const block = text.split('\n\n').find((one) => one.startsWith(movedFolderTexts.offer))
  const lines = [nearer, near, far, linked].map((work) => movedFolderTexts.moved(work, lastDayOf(work)))
  expect(block).toBe([movedFolderTexts.offer, ...lines].join('\n'))

  const { text: answer } = await begin({ new: true })
  for (const { name, workspace } of [near, far]) {
    expect(answer).not.toContain(`"${name}"`)
    expect(answer).not.toContain(workspace)
  }
  expect((await begin({ work: 'shut' })).exitCode).toBe(1)
  expect(steps).toEqual([])
})

const [oldKey, newKey] = [await keyOf('/old'), await keyOf('/shop')]
const tree = '.claude/worktrees/agent-a1'
const written = (target: string): string =>
  JSON.stringify({ kind: 'git', target, value: null, work: 'shop', session: 'shop-1', at, takenBack: null })
const holding = (work: string): string => JSON.stringify({ conversation: 'other', title: null, work })
const agent = `${data}/shop/agents/S1-BUILD.json`

/** What orchestra keeps of `/old`, where the project of the work `shop` was, and of `/old-shop` beside it. */
const kept: Readonly<Record<string, string>> = {
  ...recordsOf([
    workOf('shop', '/old'),
    workOf('done', '/old', ended),
    workOf('inner', '/old/.claude/worktrees/mine', ended),
    workOf('beside', '/old-shop', ended),
  ]),
  ...agentFiles('a1', 'S1-BUILD', { tree: `/old/${tree}`, state: 'reported' }),
  [`${data}/written/1.json`]: written('/old/.git'),
  [`${data}/written/2.json`]: written('/old-shop/.git'),
  [`${data}/held/${oldKey}.json`]: holding('shop'),
  [`${data}/held/${await keyOf('/old-shop')}.json`]: holding('beside'),
  [`${data}/waiting/${oldKey}/done-L-1.json`]: '{"cut',
  [`${data}/waiting/${newKey}/earlier-L-1.json`]: '{"cut',
}

interface GitAnswer {
  readonly exitCode: number
  readonly stdout: string
  readonly stderr: string
}
interface Move {
  /** What Git answers to the repair, or `null` where the computer has no Git. */
  readonly answer?: GitAnswer | null
  /** What it answers to every other question, where that is not the made-up one. */
  readonly refuses?: GitAnswer
  readonly files?: Readonly<Record<string, string>>
  /** The worktree of the project in which the person types. */
  readonly folder?: string
}

/** The project in its new place with the copy of one agent, where each change of a file and each repair by Git counts. */
function movedShop({ answer = { exitCode: 0, stdout: '', stderr: '' }, refuses, files = {}, folder }: Move = {}) {
  /** How many more go through before the process is gone, and how many did. */
  const count = { left: Infinity, done: 0 }
  const repaired: (readonly string[])[] = []
  const counted = <T>(change: () => Promise<T>): Promise<T> => {
    if (count.left <= 0) return Promise.reject(new Error('the process is gone'))
    count.left -= 1
    count.done += 1
    return change()
  }
  const calls = ({ fs, process }: EngineInterface): object => ({
    fs: {
      ...fs,
      rename: (from: string, to: string) => counted(() => fs.rename(from, to)),
      remove: (path: string) => counted(() => fs.remove(path)),
    },
    process: {
      run: ((argv, init) => {
        const [, action, ...args] = argv.slice(argv.indexOf('worktree') - 1)
        if (action !== 'worktree' || args[0] !== 'repair') {
          return refuses === undefined ? process.run(argv, init) : Promise.resolve(refuses)
        }
        if (answer === null) return Promise.reject(new Error('$.process.run(git) failed to start: ENOENT'))
        return counted(() => {
          repaired.push(args.slice(1))
          return Promise.resolve(answer)
        })
      }) as EngineInterface['process']['run'],
    },
  })
  const shop = shopWith({ files: kept }, calls, folder)
  for (const [path, text] of Object.entries(files)) shop.files.set(path, text)
  shop.files.set(`/shop/${tree}/.git`, 'gitdir: /old/.git/worktrees/agent-a1\n')
  const read = (path: string): Record<string, unknown> =>
    JSON.parse(shop.files.get(path) ?? '{}') as Record<string, unknown>
  const folderOf = (work: string): unknown => read(`${data}/${work}/work.json`)['workspace']
  /** Where all but the record of `shop` names. */
  const places = () => ({
    works: ['done', 'inner', 'beside'].map(folderOf),
    written: ['1', '2'].map((id) => read(`${data}/written/${id}.json`)['target']),
    tree: read(agent)['tree'],
    repaired: repaired.at(-1),
    // A kill leaves the temporary file of its write, which nobody reads.
    waiting: [...shop.files.keys()].filter((path) => /\/waiting\/.*\.json$/.test(path)).sort(),
    isOldHeld: shop.files.has(`${data}/held/${oldKey}.json`),
    isBesideHeld: [...shop.files].filter(([path, text]) => path.includes('/held/') && text === holding('beside')).length,
  })
  return { ...shop, count, places, folderOf, folder: () => folderOf('shop') }
}

const moved = {
  works: ['/shop', '/shop/.claude/worktrees/mine', '/old-shop'],
  written: ['/shop/.git', '/old-shop/.git'],
  tree: `/shop/${tree}`,
  repaired: [`/shop/${tree}`],
  waiting: ['done-L-1.json', 'earlier-L-1.json'].map((name) => `${data}/waiting/${newKey}/${name}`),
  isOldHeld: false,
  isBesideHeld: 1,
}

test('the yes brings all that was kept of the old folder here and goes on with the work, and the same call finishes one that was cut short', { timeoutMs: loadLimit }, async () => {
  const whole = movedShop()
  const { text, exitCode } = await whole.begin({ work: 'shop' })
  expect(exitCode).toBe(0)
  expect(text).toContain(movedFolderTexts.brought('shop', ['done', 'inner'], '/old', '/shop'))
  expect(whole.places()).toEqual(moved)
  expect(whole.folder()).toBe('/shop')
  expect(JSON.parse(whole.files.get(held) ?? '')).toMatchObject({ conversation: 'this-conversation', work: 'shop' })

  let cuts = 0
  for (let left = 0; left < whole.count.done; left += 1) {
    const cut = movedShop()
    cut.count.left = left
    const first = await cut.begin({ work: 'shop' })
    // Until all else stands the work is still one whose folder is gone, so a start offers it again.
    if (cut.folder() === '/shop') expect([left, cut.places()]).toEqual([left, moved])
    else {
      cuts += 1
      expect([left, first.exitCode]).toEqual([left, 1])
    }
    cut.count.left = Infinity
    if (cut.folder() === '/old') expect((await cut.begin()).text).toContain(movedFolderTexts.offer)
    expect((await cut.begin({ work: 'shop' })).exitCode).toBe(0)
    expect([left, cut.places(), cut.folder()]).toEqual([left, moved, '/shop'])
  }
  // The entry in `written/`, the file in `held/`, the two steps of the list, Git, the agent and three works.
  expect(cuts).toBe(9)
})

test('a worktree on either side of the move gets what is its own, and the project keeps the rest', async () => {
  const [mine, other] = ['/shop/.claude/worktrees/mine', '/shop/.claude/worktrees/other']
  const inner = recordsOf([workOf('inner', '/old/.claude/worktrees/mine')])
  const stands = { [`${mine}/.git`]: 'gitdir: /old/.git/worktrees/mine\n' }
  const copies = [`/shop/${tree}`]
  const cases = [
    // The person types in a worktree of the moved project.
    ['shop', { folder: other }, { shop: other, done: other, inner: mine }, [other, ...copies], 0],
    // The work ran in a worktree of it, which stands in the new place, or is gone.
    ['inner', { files: { ...inner, ...stands } }, { shop: '/shop', done: '/shop', inner: mine }, [mine, ...copies], 1],
    ['inner', { files: inner }, { shop: '/shop', done: '/shop', inner: '/shop' }, copies, 0],
  ] as const
  for (const [name, move, folders, repaired, code] of cases) {
    const shop = movedShop(move)
    const { text, exitCode } = await shop.begin({ work: name })
    const [works, places] = [Object.keys(folders), shop.places()]
    const found = Object.fromEntries(works.map((work) => [work, shop.folderOf(work)]))
    expect({ ...places, works: found, repaired: [...(places.repaired ?? [])].sort() }).toEqual({
      ...moved,
      works: folders,
      repaired: [...repaired].sort(),
    })
    expect([name, exitCode]).toEqual([name, code])
    const said = code === 1 ? workTexts.elsewhere('inner', mine) : workTexts.goesOnBetween(name, null)
    expect(text).toContain(said.split('.')[0])
  }
})

test('a file that another program holds keeps the work where it was, and a copy that Git does not find is told', async () => {
  const shut = movedShop()
  shut.holdFile(agent, 'EBUSY', Infinity)
  const { text, exitCode } = await shut.begin({ work: 'shop' })
  expect(exitCode).toBe(1)
  expect(text).toContain(agent)
  expect(text).toContain(movedFolderTexts.cutShort('shop'))
  expect(shut.folder()).toBe('/old')

  const stderr = 'error: .git file broken: /shop/x/.git\nrepair: gitdir incorrect: /shop/y\n'
  const lost = movedShop({ answer: { exitCode: 1, stdout: '', stderr } })
  const answer = await lost.begin({ work: 'shop' })
  expect(answer.exitCode).toBe(0)
  expect(answer.text).toContain(movedFolderTexts.notRepaired('error: .git file broken: /shop/x/.git'))
  expect(lost.folder()).toBe('/shop')

  // A project without the folder of the agents' copies has none to repair.
  const bare = movedShop()
  bare.files.delete(`/shop/${tree}/.git`)
  expect((await bare.begin({ work: 'shop' })).exitCode).toBe(0)

  // Without Git, or where it refuses the folder, nobody could tell later where the copies lie.
  const words = "fatal: detected dubious ownership in repository at '/shop'"
  const stops: readonly (readonly [Move, string])[] = [
    [{ answer: null }, movedFolderTexts.gitMissing],
    [{ refuses: { exitCode: 128, stdout: '', stderr: words } }, movedFolderTexts.gitRefuses(words)],
  ]
  for (const [move, said] of stops) {
    const stopped = movedShop(move)
    const ended = await stopped.begin({ work: 'shop' })
    expect(ended.exitCode).toBe(1)
    expect(ended.text).toContain(`${said}\n\n${movedFolderTexts.cutShort('shop')}`)
    expect(stopped.folder()).toBe('/old')
  }
})

test('taking up a work whose worktree is gone leaves the list of the project and the hold of another worktree where they are', async () => {
  const other = '/shop/.claude/worktrees/bar'
  const waiting = `${data}/waiting/${await keyOf('/shop')}/old-L-1.json`
  const hold = `${data}/held/${await keyOf(other)}.json`
  const { begin, files } = shopWith({
    files: {
      ...recordsOf([workOf('foo', '/shop/.claude/worktrees/foo'), workOf('till', other, { sessions: [{ ...session, end: null }] })]),
      [hold]: JSON.stringify({ conversation: 'live', title: null, work: 'till' }),
      [waiting]: JSON.stringify({ id: 'L-1', at, kind: 'question', text: 'Keep it?', holder: 'person', work: 'old', movedAt: at }),
    },
  })
  expect((await begin({ work: 'foo' })).text).not.toContain('did not finish')
  expect([files.has(waiting), files.has(hold)]).toEqual([true, true])
  expect((JSON.parse(files.get(`${data}/foo/work.json`) ?? '') as Work).workspace).toBe('/shop')
})
