import type { EngineInterface } from 'claude-code'
import { expect, test } from 'claude-code/testing'
import { keyOf } from '../mod/core/paths.ts'
import type { Session, Work } from '../mod/core/records.ts'
import { timeAt } from '../mod/core/time.ts'
import type { Answer, JsonObject } from '../mod/core/types.ts'
import { answerCall } from '../mod/ops/do.ts'
import { makeRegistry } from '../mod/ops/registry.ts'
import { estimateTexts } from '../mod/text/estimate.ts'
import { folderTexts } from '../mod/text/folder.ts'
import { secretStrings } from '../mod/text/secrets.ts'
import { renderTexts } from '../mod/text/render.ts'
import { statusTexts } from '../mod/text/status.ts'
import { storeTexts } from '../mod/text/store.ts'
import { workSteps, workTexts } from '../mod/text/work.ts'
import { data, held, run, sessionRecord, workRecord } from './caller.ts'
import { type Calls, type Engine, type Given, makeEngine, now, standIn } from './engine.ts'

const shop = `${data}/shop`
const before = timeAt(now - 86_400_000)

// The calls, as the dispatch makes them

interface Folder extends Engine {
  readonly $: EngineInterface
  /** The programs that were started. */
  readonly ran: (readonly string[])[]
}

/** What git prints and ends with, or `null` where there is none. */
type Programs = (
  argv: readonly string[],
) => { readonly exitCode: number; readonly stdout: string; readonly stderr?: string } | null

/** A folder `/shop` in which the conversation `me` runs, with no git unless `programs` says otherwise. */
function folderOf(files: Given['files'] = {}, given: Given = {}, programs: Programs = () => null): Folder {
  const engine = makeEngine({
    conversation: 'me',
    env: { HOME: '/home/ada' },
    ...given,
    files: { '/shop/a.txt': '', '/plugin/.claude-plugin/plugin.json': '{"version":"1.0.0"}', ...files },
  })
  const ran: (readonly string[])[] = []
  const $ = standIn(engine.$, {
    process: {
      run: (argv: readonly string[]) => {
        ran.push(argv)
        const answer = programs(argv)
        return answer === null
          ? engine.$.process.run([...argv])
          : Promise.resolve({ stderr: '', ...answer })
      },
    },
  })
  return { ...engine, $, ran }
}

/** The same folder with some of the calls on files replaced. */
const withFiles = (folder: Folder, fs: Calls['fs']): Folder => ({ ...folder, $: standIn(folder.$, { fs }) })

/** A call the person typed, or one with another origin. */
const call = ({ $ }: Pick<Folder, '$'>, operation: string, input: JsonObject, origin = 'composer'): Promise<Answer> =>
  answerCall($, makeRegistry($), { operation, input, caller: 'person', agentId: null, origin }, run)

const readWork = ({ files }: Pick<Engine, 'files'>, name = 'shop'): Work =>
  JSON.parse(files.get(`${data}/${name}/work.json`) ?? 'null') as Work
const readHeld = ({ files }: Pick<Engine, 'files'>): unknown => JSON.parse(files.get(held) ?? 'null')
const logOf = ({ files }: Pick<Engine, 'files'>, work = 'shop'): { kind: string; session: string }[] =>
  (files.get(`${data}/${work}/log/0001.jsonl`) ?? '')
    .split('\n')
    .filter((line) => line !== '')
    .map((line) => JSON.parse(line) as { kind: string; session: string })
const kindsOf = (folder: Pick<Engine, 'files'>): string[] => logOf(folder).map(({ kind }) => kind)

// The files

const session = (name: string, conversation: string, over: Partial<Session> = {}): Session =>
  sessionRecord({ name, start: before, conversations: [{ id: conversation, title: null, since: before }], ...over })

const work = (sessions: readonly Session[], over: Partial<Work> = {}): Work =>
  workRecord({ createdAt: before, sessions, ...over })

const heldBy = (conversation: string, name = 'shop'): string =>
  JSON.stringify({ conversation, title: 'Booking 2', work: name })

// `open`, a new work

/** It only reads, so that it opens in a folder without git. */
const newShop = { work: 'shop', kind: 'research', request: ['Make a shop.', 'It sells\ntea, e.g. green.'] }

test('a new work is written whole, with the request in the words of the person', async () => {
  const folder = folderOf()
  const answer = await call(folder, 'open', { ...newShop, way: 'simple', unchecked: true, wayReason: 'It is one page.' })
  expect(answer).toEqual({ text: workTexts.opened('shop-1', 'shop', shop), exitCode: 0 })
  const at = timeAt(now)
  expect(readWork(folder)).toEqual({
    format: 1,
    name: 'shop',
    kind: 'research',
    workspace: '/shop',
    remote: null,
    pluginVersion: '1.0.0',
    createdAt: at,
    end: null,
    sessions: [
      {
        number: 1,
        name: 'shop-1',
        branch: null,
        base: null,
        conversations: [{ id: 'me', title: null, since: at }],
        start: at,
        end: null,
        way: 'quick',
        wayReason: 'It is one page.',
        stoppedAt: null,
      },
    ],
  })
  expect(folder.files.get(`${shop}/request.md`)).toBe('1. Make a shop.\n2. It sells tea, e.g. green.\n')
  expect(readHeld(folder)).toEqual({ conversation: 'me', title: null, work: 'shop' })
  expect(logOf(folder)).toMatchObject([{ kind: 'opened', session: 'shop-1' }])
})

test('a session is checked at the level simple unless told otherwise', async () => {
  const folder = folderOf()
  await call(folder, 'open', newShop)
  expect(readWork(folder).sessions).toMatchObject([{ name: 'shop-1', way: 'simple', wayReason: null }])
})

test('fields that make no work are malformed and change nothing', async () => {
  const { request, kind } = newShop
  const inputs: JsonObject[] = [{}, { kind }, { kind: 'plan', request }, { session: 'shop-1', kind, request }]
  for (const input of inputs) {
    const folder = folderOf()
    const answer = await call(folder, 'open', { work: 'shop', ...input })
    expect(answer.exitCode).toBe(2)
    expect(folder.steps).toEqual([])
  }
})

test('a name that makes no work is refused and nothing is written, and so is that of an unfinished work of this folder', async () => {
  const key = ['ghp', 'Zq7Rw2Lx9Tb4'.repeat(3)].join('_')
  // This conversation's own work, at the path that the name would lead to.
  const astray = { [`${data}/../shop/work.json`]: JSON.stringify(work([session('shop-1', 'me')])) }
  const cases: [Folder, JsonObject, string][] = [
    [folderOf(), { ...newShop, work: key }, "This cannot be a work's name."],
    [folderOf(astray), { ...newShop, work: '../shop' }, "This cannot be a work's name."],
    [folderOf({ [`${shop}/work.json`]: JSON.stringify(work([])) }), newShop, workTexts.madeAlready('shop')],
    // Without a kind it is a later instruction, and no such work is open here.
    [folderOf(), { work: 'shop', request: newShop.request }, workTexts.notOpenHere('shop')],
    [folderOf(stopped(6)), { work: 'shop', request: newShop.request }, workTexts.notOpenHere('shop')],
  ]
  for (const [folder, input, said] of cases) {
    const answer = await call(folder, 'open', input)
    expect(answer.exitCode).toBe(1)
    expect(answer.text).toContain(said)
    expect(answer.text).not.toContain(key)
    expect(folder.steps).toEqual([])
  }
})

test('a name that is taken gets the next free number, which the answer names, and nothing is said of who has it', async () => {
  const of = (name: string, over: Partial<Work>): Record<string, string> => ({
    [`${data}/${name}/work.json`]: JSON.stringify(work([session(`${name}-1`, 'other')], { name, ...over })),
  })
  const ended = { end: { at: before, how: 'done' } } as const
  const cases: readonly (readonly [string, Record<string, string>, string])[] = [
    ['an open work of another project', of('shop', { workspace: '/elsewhere' }), 'shop2'],
    ['an ended one of another project', of('shop', { workspace: '/elsewhere', ...ended }), 'shop2'],
    ['one that ended here in another conversation', of('shop', ended), 'shop2'],
    ['a folder that is no work', { [`${shop}/request.md`]: '1. Mine.\n' }, 'shop2'],
    ['a folder in other letters', { [`${data}/Shop/a.txt`]: '' }, 'shop2'],
    ['the next one taken too', { ...of('shop', ended), ...of('shop2', {}) }, 'shop3'],
  ]
  for (const [what, files, name] of cases) {
    const folder = folderOf(files)
    const { text, exitCode } = await call(folder, 'open', newShop)
    expect([what, exitCode, text]).toEqual([what, 0, `${workTexts.opened(`${name}-1`, name, `${data}/${name}`)}\n\n${workTexts.nameTaken('shop', name)}`])
    expect([what, readWork(folder, name).sessions[0]?.name, readHeld(folder)]).toEqual([what, `${name}-1`, { conversation: 'me', title: null, work: name }])
    for (const [path, kept] of Object.entries(files)) expect([what, folder.files.get(path)]).toEqual([what, kept])
    // The same call again, and a later wish under the first name, go on with that work.
    expect((await call(folder, 'open', newShop)).text).toContain(workTexts.openAlready(`${name}-1`, name))
    await call(folder, 'open', { work: 'shop', request: ['It sells coffee too.'] })
    expect([what, folder.files.get(`${data}/${name}/request.md`)]).toEqual([what, expect.stringContaining('3. It sells coffee too.')])
  }
})

test('a second call adds the words that are new to the request, and says so', async () => {
  const folder = folderOf()
  await call(folder, 'open', newShop)
  const files = Object.fromEntries(folder.files)
  const path = `${shop}/request.md`
  const token = ['ghp', 'Zq7Rw2Lx9Tb4'.repeat(3)].join('_')
  const request = ['It sells\ntea, e.g. green.', 'It sells coffee\ntoo.', `Use ${token} for it.`, 'Make a shop.']
  const { text, exitCode } = await call(folder, 'open', { ...newShop, request })
  expect(exitCode).toBe(0)
  expect(text).toBe(
    [workTexts.openAlready('shop-1', 'shop'), workTexts.wordsAdded(path, 3, 5), secretStrings.notKept].join('\n\n'),
  )
  const grown = `${files[path] ?? ''}\n## 2026-01-02\n\n3. It sells coffee too.\n4. Use ${secretStrings.removed} for it.\n5. Make a shop.\n`
  expect(folder.files.get(path)).toBe(grown)
  // `end` counts from the log's line who looked at them.
  expect(changedSince(folder, files)).toEqual([logPath, path])
  // They stand there now, so a third call adds nothing.
  expect((await call(folder, 'open', { ...newShop, request })).text).toBe(
    [workTexts.openAlready('shop-1', 'shop'), workTexts.wordsThere].join('\n\n'),
  )
  expect(folder.files.get(path)).toBe(grown)
  // One in the words of an earlier sentence alone is a new one, and a later instruction names no kind.
  const later = await call(folder, 'open', { work: 'shop', request: ['It sells tea, e.g. green.'] })
  expect(later.text).toContain(workTexts.wordsAdded(path, 6, 6))
  expect(readWork(folder).kind).toBe('research')
  expect(folder.files.get(path)).toBe(`${grown}\n## 2026-01-02\n\n6. It sells tea, e.g. green.\n`)
  for (const text of folder.files.values()) expect(text).not.toContain(token)

  // They are kept although the log is held, and not said to be where the request itself is.
  for (const [held, added] of [
    [logPath, true],
    [path, false],
  ] as const) {
    const shut = folderOf(Object.fromEntries(Object.entries(files).filter(([one]) => one !== logPath)))
    shut.holdFile(held, 'EPERM', 1000)
    const again = await call(shut, 'open', { ...newShop, request })
    expect(again.exitCode).toBe(1)
    expect(again.text).toContain(storeTexts.held(held))
    expect(again.text.includes(workTexts.wordsAdded(path, 3, 5))).toBe(added)
    expect(again.text).toContain(secretStrings.notKept)
    expect(shut.files.get(path)).toBe(added ? grown : files[path])
  }
})

test('a private key that was cut at its line ends is found whole, and said once', async () => {
  // Made up, and put together as the test runs, so that no scanner takes this file for a leak.
  const edge = (word: string): string => ['-----', word, ' PRIVATE ', 'KEY-----'].join('')
  const body = ['MIIEvQIBADANBgkqhkiG9w0BAQEFAASC', 'Zq7Rw2Lx9Tb4Zq7Rw2Lx9Tb4Zq7Rw2Lx', 'Qw8=']
  const key = [edge('BEGIN'), ...body, edge('END')]
  for (const request of [
    ['Use this.', ...key, 'Then go on.'],
    ['Use this.', key.join('\r\n'), 'Then go on.'],
  ]) {
    const folder = folderOf()
    const answer = await call(folder, 'open', { ...newShop, request })
    expect(folder.files.get(`${shop}/request.md`)).toBe(`1. Use this.\n2. ${secretStrings.removed}\n3. Then go on.\n`)
    expect(answer.text.split(secretStrings.notKept)).toHaveLength(2)
    for (const text of folder.files.values()) expect(body.some((line) => text.includes(line))).toBe(false)
  }
})

/** Lets so many files come to stand. Of the next one the temporary file stays, as a kill would leave it. */
function killedAfter({ $ }: Folder, count: number): Pick<Folder, '$'> {
  let left = count
  const unlessDead = <T>(work: () => Promise<T>): Promise<T> =>
    left > 0 ? work() : Promise.reject(new Error('the process is gone'))
  const rename = (from: string, to: string) =>
    unlessDead(async () => {
      await $.fs.rename(from, to)
      left -= 1
    })
  const remove = (path: string) => unlessDead(() => $.fs.remove(path))
  return { $: standIn($, { fs: { rename, remove } }) }
}

test('a new work that was cut short at any step is none or a whole one, and a second call completes it', async () => {
  const stands: boolean[] = []
  const { takeFolder, writeRequest, writeWork, writeLog } = workSteps
  for (const [count, step] of [takeFolder, writeRequest, writeWork, writeLog].entries()) {
    const first = folderOf()
    const broken = await call(killedAfter(first, count), 'open', newShop)
    expect(broken.exitCode).toBe(1)
    expect(broken.text).toContain(`It broke at this step: ${step}.`)
    expect(broken.text).toContain('"open" did not finish.')
    const isThere = first.files.has(`${shop}/work.json`)
    stands.push(isThere)
    if (isThere) expect(first.files.has(`${shop}/request.md`)).toBe(true)

    // The conversation is continued in a new process, which remembers nothing.
    const second = folderOf(Object.fromEntries(first.files))
    expect((await call(second, 'open', newShop)).exitCode).toBe(0)
    expect([readWork(second).sessions, readWork(second, 'shop2')]).toMatchObject([[{ name: 'shop-1', end: null }], null])
    expect(second.files.get(`${shop}/request.md`)).toBe('1. Make a shop.\n2. It sells tea, e.g. green.\n')
    expect(kindsOf(second)).toEqual(['opened'])
  }
  expect(stands).toEqual([false, false, false, true])
})

test('other words of a second call stand behind those that the first had saved', async () => {
  const first = folderOf()
  await call(killedAfter(first, 2), 'open', newShop)
  const second = folderOf(Object.fromEntries(first.files))
  expect((await call(second, 'open', { ...newShop, request: ['It sells coffee too.'] })).exitCode).toBe(0)
  const words = second.files.get(`${shop}/request.md`)
  for (const sentence of ['Make a shop.', 'It sells tea, e.g. green.', 'It sells coffee too.']) {
    expect(words).toContain(sentence)
  }
})

test('a copy of the folder of a work that is open here is not taken for a work', async () => {
  const folder = folderOf()
  await call(folder, 'open', newShop)
  const copy = `${shop}-old/work.json`
  folder.files.set(copy, folder.files.get(`${shop}/work.json`) ?? '')
  const kept = folder.files.get(copy)
  expect((await call(folder, 'open', { ...newShop, work: 'shop-old' })).exitCode).toBe(0)
  expect([readHeld(folder), folder.files.get(copy)]).toEqual([expect.objectContaining({ work: 'shop-old2' }), kept])
})

test('whoever takes the folder is told so, though a later step breaks or refuses', async () => {
  const note = "'shop' was last worked on in the conversation 'Booking 2'"
  const beside = stopped(6)
  const calls: [string, JsonObject, number][] = [
    ['open', { ...newShop, work: 'till' }, 1],
    ['begin', {}, 1],
  ]
  for (const [operation, input, count] of calls) {
    const folder = folderOf(beside)
    const { text, exitCode } = await call(killedAfter(folder, count), operation, input)
    expect(exitCode).toBe(1)
    expect(text).toStartWith(note)
    expect(text).toContain(`"${operation}" did not finish.`)
    expect(readHeld(folder)).toMatchObject({ conversation: 'me' })
  }
  // Nothing has changed hands where the file that names the conversation could not be written.
  const full = await call(killedAfter(folderOf(beside), 0), 'begin', {})
  expect(full.text).not.toContain(note)

  // Where the record is held the call ends there, and the next one enters this conversation.
  const shut = folderOf(beside)
  shut.holdFile(`${shop}/work.json`, 'EPERM', 1000)
  const held = await call(shut, 'begin', {})
  expect(held.exitCode).toBe(1)
  expect(held.text).toContain(workTexts.notTaken(`${shop}/work.json`))
  expect(held.text).toStartWith(note)
  shut.holdFile(`${shop}/work.json`, 'EPERM', 0)
  expect((await call(shut, 'begin', {})).exitCode).toBe(0)
  expect(readWork(shut).sessions[0]?.conversations.map(({ id }) => id)).toEqual(['old', 'me'])
})

test('a file another program holds ends the call with 1 and its name', async () => {
  const folder = folderOf()
  folder.holdFile(`${shop}/work.json`, 'EPERM', 1000)
  const token = ['ghp', 'Zq7Rw2Lx9Tb4'.repeat(3)].join('_')
  const answer = await call(folder, 'open', { ...newShop, request: [`Use ${token} for it.`] })
  expect(answer.exitCode).toBe(1)
  expect(answer.text).toContain(storeTexts.held(`${shop}/work.json`))
  // The request stands by now, and the person hears what it lacks.
  expect(answer.text).toContain(secretStrings.notKept)

  // Once the file is free, the same call completes the work that this conversation began.
  folder.holdFile(`${shop}/work.json`, 'EPERM', 0)
  const again = await call(folder, 'open', { ...newShop, request: [`Use ${token} for it.`] })
  expect(again.exitCode).toBe(0)
  expect(again.text).toStartWith(workTexts.opened('shop-1', 'shop', shop))
  expect(readWork(folder).sessions).toMatchObject([{ name: 'shop-1', end: null }])
  expect(kindsOf(folder)).toEqual(['opened'])
})

test('a work that another conversation made of this name meanwhile gets no word of this one', async () => {
  const plain = folderOf()
  const others = JSON.stringify(work([session('shop-1', 'other')], { workspace: '/elsewhere' }))
  const folder = withFiles(plain, {
    rename: async (from: string, to: string) => {
      await plain.$.fs.rename(from, to)
      if (to === held) plain.files.set(`${shop}/work.json`, others)
    },
  })
  const { text, exitCode } = await call(folder, 'open', newShop)
  expect([exitCode, text]).toEqual([0, expect.stringContaining(workTexts.nameTaken('shop', 'shop2'))])
  expect(readWork(folder)).toMatchObject({ workspace: '/elsewhere', sessions: [{ start: before }] })
  expect(folder.files.has(`${shop}/request.md`)).toBe(false)
})

test('a next stage that another conversation begins meanwhile is not begun a second time', async () => {
  const over = session('shop-1', 'other', { end: before, nextStage: 'The members.' })
  const plain = folderOf({ [`${shop}/work.json`]: JSON.stringify(work([over], { kind: 'question', end: { at: before, how: 'done' } })) })
  const others = JSON.stringify(work([over, session('shop-2', 'other', { number: 2 })], { kind: 'question' }))
  const folder = withFiles(plain, {
    rename: async (from: string, to: string) => {
      await plain.$.fs.rename(from, to)
      if (to === held) plain.files.set(`${shop}/work.json`, others)
    },
  })
  const { text, exitCode } = await call(folder, 'open', { work: 'shop', request: ['The members.'] })
  expect([exitCode, text]).toEqual([1, expect.stringContaining('An unfinished work named "shop" waits in this folder already')])
  expect(readWork(folder).sessions.map(({ name }) => name)).toEqual(['shop-1', 'shop-2'])
  expect(folder.files.has(`${shop}/request.md`)).toBe(false)
})

test('a work that another folder made of this name while this one waited gets no conversation of this one', async () => {
  const plain = folderOf()
  const others = JSON.stringify(work([session('shop-1', 'other')], { workspace: '/elsewhere' }))
  const read = (path: string) => {
    // The names are read by now, and the folder is not taken yet.
    if (path === '/plugin/.claude-plugin/plugin.json') plain.files.set(`${shop}/work.json`, others)
    return plain.$.fs.read(path)
  }
  const folder = withFiles(plain, { read })
  const { text, exitCode } = await call(folder, 'open', newShop)
  expect([exitCode, text]).toEqual([0, expect.stringContaining(workTexts.nameTaken('shop', 'shop2'))])
  expect(folder.files.get(`${shop}/work.json`)).toBe(others)
  expect(readHeld(folder)).toMatchObject({ work: 'shop2' })
})

test('who opens a work again after another conversation took it is told of that one', async () => {
  const folder = folderOf()
  await call(folder, 'open', newShop)
  const line = JSON.parse(folder.files.get(logPath) ?? '') as JsonObject
  folder.files.set(logPath, `${JSON.stringify({ ...line, at: before })}\n`)
  folder.files.set(held, heldBy('other'))
  const { text } = await call(folder, 'open', newShop)
  expect(text).toContain(workTexts.openAlready('shop-1', 'shop'))
  expect(text).toContain('then stops')
})

test('a work that another conversation opens meanwhile keeps the folder', async () => {
  const overtaken = (answers: readonly string[]): { folder: Folder; plain: Folder } => {
    const plain = folderOf({}, { answers, listed: atWork })
    const manifest = '/plugin/.claude-plugin/plugin.json'
    const read = (path: string) => {
      // The names are read by now, and the folder is not taken yet.
      if (path === manifest) for (const [file, text] of Object.entries(stopped(0))) plain.files.set(file, text)
      return plain.$.fs.read(path)
    }
    return { folder: withFiles(plain, { read }), plain }
  }
  const input = { ...newShop, work: 'till' }
  const script = overtaken([])
  const declined = await call(script.folder, 'open', input, 'sdk')
  expect(declined.exitCode).toBe(1)
  expect(declined.text).toContain("The work in this folder was last worked on in the conversation 'Booking 2'.")
  expect(readHeld(script.plain)).toMatchObject({ conversation: 'old', work: 'shop' })
  expect(script.plain.steps).toEqual([])

  const typed = overtaken(['Go on here'])
  expect((await call(typed.folder, 'open', input)).exitCode).toBe(0)
  expect(typed.plain.asked).toHaveLength(1)
  expect(readHeld(typed.plain)).toMatchObject({ conversation: 'me', work: 'till' })
})

test('where the data folder does not open a new work is refused with its name', async () => {
  const plain = folderOf({ [`${data}/till/work.json`]: JSON.stringify(work([], { name: 'till' })) })
  const folder = withFiles(plain, {
    list: (path: string) =>
      path === data ? Promise.reject(new Error(`$.fs.list(${data}) failed: EACCES`)) : plain.$.fs.list(path),
  })
  const { text, exitCode } = await call(folder, 'open', newShop)
  expect(exitCode).toBe(1)
  expect(text).toContain(`${data} cannot be read: `)
  expect(folder.steps).toEqual([])
})

test("a work whose folder is a link out of orchestra's data folder is not opened", async () => {
  const given = { ...stopped(6), [`${shop}/work.json`]: JSON.stringify(work([session('shop-1', 'me')])) }
  const plain = folderOf(given)
  const stat = (path: string, options?: { resolve: true }) =>
    path === shop
      ? Promise.resolve({ kind: 'dir', size: 0, mtimeMs: 0, isLink: options === undefined, realPath: '/old/shop' })
      : plain.$.fs.stat(path)
  const list = async (path: string) =>
    (await plain.$.fs.list(path)).map((one) => (`${path}/${one.name}` === shop ? { ...one, isLink: true } : one))
  const folder = withFiles(plain, { stat, list })
  const { text, exitCode } = await call(folder, 'open', { work: 'shop', request: ['It sells coffee.'] })
  expect(exitCode).toBe(1)
  expect(text).toContain(workTexts.notOpenHere('shop'))
  expect(changedSince(folder, given)).toEqual([])
  expect((await call(folder, 'begin', { work: 'shop' })).text).toContain('it is a link to /old/shop')
  const bare = await call(folder, 'begin', {})
  expect(bare.exitCode).toBe(1)
  expect(bare.text).toStartWith(statusTexts.workNotKnown(shop))
  expect((await call(folder, 'status', { full: true })).text).toContain(`- ${shop} cannot be read: it is a link to /old/shop`)
})

// `begin`

const minutesAgo = (minutes: number): string => timeAt(now - minutes * 60_000)

/** The conversation `old`, listed as one in which Claude is at work. */
const atWork = [{ sessionId: 'old', status: 'busy' }]

/** The open session of a conversation, `old` by default, whose last line in the log is so many minutes old. */
const stopped = (minutes: number, sessions = [session('shop-1', 'old')]): Record<string, string> => {
  const line = { at: minutesAgo(minutes), kind: 'opened', session: 'shop-1', conversation: 'old' }
  return {
    [held]: heldBy('old'),
    [`${shop}/work.json`]: JSON.stringify(work(sessions)),
    [`${shop}/log/0001.jsonl`]: `${JSON.stringify(line)}\n`,
  }
}

/** The files that are new, changed or gone. */
function changedSince(folder: Pick<Engine, 'files'>, given: Readonly<Record<string, string>>): string[] {
  const old = new Map(Object.entries({ '/shop/a.txt': '', ...given }))
  const paths = new Set([...folder.files.keys(), ...old.keys()].filter((path) => !path.startsWith('/plugin/')))
  return [...paths].filter((path) => folder.files.get(path) !== old.get(path)).sort()
}
const logPath = `${shop}/log/0001.jsonl`

/** The part on the folder, which every answer of `begin` holds, where git is missing. */
const looked = [folderTexts.found, folderTexts.git('missing'), folderTexts.install.linux].join('\n')

test('with no work in the folder begin says so and changes nothing', async () => {
  const till = JSON.stringify(work([], { name: 'till', workspace: '/till' }))
  const folder = folderOf({ [`${data}/till/work.json`]: till, '/till/a.txt': '' })
  const none = renderTexts.noneHere(['Chrome', 'Chromium', 'Edge'])
  const long = `${estimateTexts.beforeYes} ${estimateTexts.tookInTrials({ from: 1, likely: 4, to: 40, mostly: 10 }, { from: 3, likely: 18, to: 44, mostly: 20 })} ${estimateTexts.tookLarge} ${estimateTexts.addsReading(null)} ${estimateTexts.reckonedOfWeek(null)}`
  expect(await call(folder, 'begin', {})).toEqual({ text: `${workTexts.noneWaits}\n\n${none}\n\n${long}\n\n${looked}`, exitCode: 0 })
  expect(folder.steps).toEqual([])
})

test('where nothing waits an unfinished work is named whose folder is gone and may be this one, and no other', async () => {
  const cases: readonly (readonly [string, Partial<Work>, boolean])[] = [
    ['renamed', { workspace: '/tea-shop' }, true],
    ['moved', { workspace: '/old/shop' }, true],
    ['still there', { workspace: '/till' }, false],
    ['of another name in another place', { workspace: '/old/cafe' }, false],
    ['over', { workspace: '/tea-shop', end: { at: before, how: 'done' } }, false],
  ]
  for (const [what, over, isNamed] of cases) {
    const folder = folderOf({ [`${data}/tea/work.json`]: JSON.stringify(work([session('tea-1', 'old')], { name: 'tea', ...over })), '/till/a.txt': '' })
    const said = isNamed ? workTexts.folderGone('tea', over.workspace ?? '') : workTexts.noneWaits
    expect([what, (await call(folder, 'begin', {})).text.split('\n\n')[0]]).toEqual([what, said])
    expect([what, (await call(folder, 'status', {})).text.split('\n\n')[0]]).toEqual([what, isNamed ? said : statusTexts.noWork])
  }
})

test('for new work begin names the browser there is, or none, and nothing where the look breaks or takes long', async () => {
  const chrome = '/usr/bin/google-chrome'
  const names = renderTexts.willUse('Chrome', chrome)
  const env = { HOME: '/home/ada', PATH: '/usr/bin' }
  for (const [what, input, files, says] of [
    ['a request', { new: true }, { [chrome]: '' }, names],
    ['no request', {}, { [chrome]: '' }, names],
    ['no browser', { new: true }, {}, 'tell them that nobody can see here how it looks.'],
    ['a work that goes on', {}, { ...stopped(6), [chrome]: '' }, null],
    ['a look that breaks', { new: true }, { [chrome]: '' }, null],
    ['a look that takes long', { new: true }, { [chrome]: '' }, null],
  ] as const) {
    const folder = folderOf(files, { env })
    const { $ } = folder
    const exists = async (path: string): Promise<boolean> => {
      if (what === 'a look that takes long' && path === chrome) await $.clock.sleep(10_000)
      return $.fs.exists(path)
    }
    const get = (name: string) =>
      what === 'a look that breaks' && name === 'PATH' ? Promise.reject(new Error('it broke')) : $.env.get(name)
    const altered = standIn($, { env: { get }, fs: { exists } })
    const { text, exitCode } = await call({ $: altered }, 'begin', input)
    expect([what, exitCode]).toEqual([what, 0])
    expect([what, text.includes(says ?? '`render`')]).toEqual([what, says !== null])
    expect([what, text.includes('left out') || text.includes('it broke')]).toEqual([what, false])
  }
})

test('the one work that was stopped is gone on with, and the answer says where it was left', async () => {
  const given = stopped(6)
  const folder = folderOf(given)
  const { text, exitCode } = await call(folder, 'begin', {})
  expect(exitCode).toBe(0)
  expect(folder.asked).toEqual([])
  expect(text).toStartWith("'shop' was last worked on in the conversation 'Booking 2'")
  const goesOn = workTexts.goesOnInSession('shop', 'shop-1', 'thorough')
  expect(text).toContain(`${goesOn}\n${workTexts.request(`${shop}/request.md`)}`)
  expect(text).toContain(looked)
  // Who was there before is said once.
  expect(text.split('last worked on')).toHaveLength(2)
  expect(changedSince(folder, given)).toEqual([held, logPath, `${shop}/work.json`].sort())
  expect(readWork(folder).sessions[0]?.conversations.map(({ id }) => id)).toEqual(['old', 'me'])
  expect(kindsOf(folder)).toEqual(['opened', 'wentOn'])

  const files = [...folder.files]
  expect((await call(folder, 'begin', {})).exitCode).toBe(0)
  expect([...folder.files]).toEqual(files)
})

test('a begin that was cut short before its line of the log writes it when it is called again', async () => {
  const first = folderOf(stopped(6))
  expect((await call(killedAfter(first, 1), 'begin', {})).exitCode).toBe(1)
  expect(kindsOf(first)).toEqual(['opened'])
  const second = folderOf(Object.fromEntries(first.files))
  expect((await call(second, 'begin', {})).exitCode).toBe(0)
  expect(logOf(second)).toMatchObject([{ kind: 'opened' }, { kind: 'wentOn', conversation: 'me' }])
})

test('a work is found though the file that names the conversation of its folder was deleted by hand', async () => {
  const folder = folderOf(stopped(1))
  folder.files.delete(held)
  const { text, exitCode } = await call(folder, 'begin', {})
  expect(exitCode).toBe(0)
  // Nobody has to be told of another conversation, since none is named.
  expect(text).toStartWith(workTexts.goesOnInSession('shop', 'shop-1', 'thorough'))
  expect(readHeld(folder)).toMatchObject({ conversation: 'me', work: 'shop' })
})

test('beside the damaged record of the work that stands in the folder begin takes no other, and ends with 1', async () => {
  const till = { [`${data}/till/work.json`]: JSON.stringify(work([session('till-1', 'other')], { name: 'till' })) }
  for (const [conversation, others] of [
    ['me', till],
    ['old', till],
    ['old', {}],
  ] as const) {
    const given = { ...stopped(6), [held]: heldBy(conversation), [`${shop}/work.json`]: '{"format":', ...others }
    const folder = folderOf(given)
    const { text, exitCode } = await call(folder, 'begin', {})
    expect(exitCode).toBe(1)
    expect(text).toStartWith(statusTexts.workNotKnown(`${shop}/work.json`))
    expect(text).toContain(`- ${shop}/work.json: `)
    expect(text).not.toContain(workTexts.noneWaits)
    expect(changedSince(folder, given)).toEqual([])
  }
})

test('with several works begin names them and takes none, until it is given a name', async () => {
  const till = work([session('till-1', 'other')], { name: 'till', kind: 'research' })
  const elsewhere = work([], { name: 'cafe', workspace: '/cafe' })
  const given = {
    ...stopped(6),
    [`${data}/till/work.json`]: JSON.stringify(till),
    [`${data}/till/agents/H.json`]: '{"name":"H","session":"till-1","state":"ended","report":null}',
    [`${data}/cafe/work.json`]: JSON.stringify(elsewhere),
    '/cafe/a.txt': '',
  }
  const folder = folderOf(given)
  const { text, exitCode } = await call(folder, 'begin', {})
  expect(exitCode).toBe(0)
  for (const said of [workTexts.severalWait, '"shop" (build)', '"till" (research)']) expect(text).toContain(said)
  expect(text).not.toContain('cafe')
  expect(text).toContain('/orchestra:do begin work=')
  expect(folder.steps).toEqual([])

  for (const other of ['cafe', 'shed']) {
    expect((await call(folder, 'begin', { work: other })).text).toContain(workTexts.notWaiting(['shop', 'till']))
  }
  expect(folder.steps).toEqual([])
  const taken = await call(folder, 'begin', { work: 'till' })
  expect(taken.text).toContain(workTexts.goesOnInSession('till', 'till-1', 'thorough'))
  expect(taken.text).toContain(workTexts.helpers('till', [{ name: 'H' }]))
  expect(readHeld(folder)).toMatchObject({ conversation: 'me', work: 'till' })
  // From here on a bare one goes on with the work at hand, and names the other one.
  const bare = await call(folder, 'begin', {})
  expect(bare.text).toContain(workTexts.goesOnInSession('till', 'till-1', 'thorough'))
  expect(bare.text).toContain(workTexts.waitToo('till', ['shop']))
  expect(readHeld(folder)).toMatchObject({ conversation: 'me', work: 'till' })
  // The folder's other work is taken by the same conversation, which is worth a line of its log too.
  await call(folder, 'begin', { work: 'shop' })
  expect(kindsOf(folder)).toEqual(['opened', 'wentOn'])
})

test('for new work begin asks and writes nothing, and open then asks no more', async () => {
  const given = stopped(1)
  const folder = folderOf(given, { answers: ['Go on here'], listed: atWork })
  const { text, exitCode } = await call(folder, 'begin', { new: true })
  expect(exitCode).toBe(0)
  expect(text).toContain('"shop" (build)')
  // That conversation goes on until `open`.
  expect(text).not.toContain('then stops')
  expect(folder.asked).toHaveLength(1)
  expect(folder.steps).toEqual([])
  expect((await call(folder, 'open', { ...newShop, work: 'till' })).exitCode).toBe(0)
  expect(folder.asked).toHaveLength(1)
  expect(readHeld(folder)).toMatchObject({ conversation: 'me', work: 'till' })
  expect(folder.files.get(`${shop}/work.json`)).toBe(given[`${shop}/work.json`])

  const refused = folderOf(given, { answers: ['Leave it there'], listed: atWork })
  expect((await call(refused, 'begin', { new: true })).exitCode).toBe(1)
  expect(refused.steps).toEqual([])
  expect((await call(refused, 'begin', { new: true, work: 'shop' })).exitCode).toBe(2)
})

test('a begin that nobody typed fails beside a session that has not ended, as every other change does', async () => {
  const inputs: JsonObject[] = [{}, { new: true }]
  for (const input of inputs) {
    const folder = folderOf(stopped(600))
    const { text, exitCode } = await call(folder, 'begin', input, 'sdk')
    expect(exitCode).toBe(1)
    expect(text).toContain(
      "The work in this folder was last worked on in the conversation 'Booking 2'. Type /orchestra:start there or here to go on.",
    )
    expect(folder.steps).toEqual([])
  }
})

test('the works are looked for by begin, for the name of its next check and by its sweep, and not by open', async () => {
  const other = `${data}/till/work.json`
  const given = { ...stopped(6), [other]: JSON.stringify(work([], { name: 'till', workspace: '/till' })) }
  const plain = folderOf(given)
  const seen: string[] = []
  const folder = withFiles(plain, {
    read: (path: string) => (seen.push(path), plain.$.fs.read(path)),
  })
  await call(folder, 'begin', {})
  await call(folder, 'open', { work: 'shop', request: ['It sells coffee.'] })
  expect(seen.filter((path) => path === other)).toHaveLength(3)
})

test('a file that does not open is named after 20 seconds', async () => {
  const given = stopped(6)
  const plain = folderOf(given)
  const path = `${shop}/work.json`
  const asked: string[] = []
  const folder = withFiles(plain, {
    read: (one: string) => {
      if (one !== path) return plain.$.fs.read(one)
      asked.push(one)
      return new Promise(() => undefined)
    },
  })
  const ended = call(folder, 'begin', {}).then(async (answer) => ({ ...answer, at: await folder.$.clock.now() }))
  // The clock stands still until the file is asked for, and then moves by seconds. A digest is waited for, since the call
  // waits for one too, and a chain of promises alone would never let that one through.
  for (let turn = 0; turn < 1000 && asked.length === 0; turn += 1) await keyOf('/shop')
  for (let second = 0; second < 60; second += 1) await folder.$.clock.sleep(1000)
  const { text, exitCode, at } = await ended
  expect(exitCode).toBe(1)
  expect(text).toContain(path)
  expect(text).toContain('try again in some minutes')
  const seconds = (at - now) / 1000
  // The clock goes on while the answer is put together.
  expect(seconds >= 20 && seconds < 40, `${String(seconds)} seconds`).toBe(true)
  expect(folder.steps).toEqual([])
})

test('a data folder that does not open ends begin with its name, and not as if no work waited', async () => {
  const base = folderOf(stopped(6))
  const cases: readonly (readonly [string, () => Promise<unknown>])[] = [
    ['it did not open within 20 seconds', () => new Promise(() => undefined)],
    ['(EACCES)', () => Promise.reject(new Error(`$.fs.list(${data}) failed: EACCES`))],
  ]
  for (const [reason, open] of cases) {
    const folder = withFiles(base, { list: (path: string) => (path === data ? open() : base.$.fs.list(path)) })
    const ended = call(folder, 'begin', {})
    const done = { isDone: false }
    void ended.finally(() => {
      done.isDone = true
    })
    for (let second = 0; second < 1000 && !done.isDone; second += 1) {
      await keyOf('/shop')
      if (second > 20) await folder.$.clock.sleep(1000)
    }
    expect(done.isDone, reason).toBe(true)
    const { text, exitCode } = await ended
    expect(exitCode).toBe(1)
    expect(text).toContain(`${data} cannot be read: `)
    expect(text).toContain(reason)
    expect(folder.steps).toEqual([])
  }
})

test('status and doctor run and name a data folder that cannot be listed', async () => {
  for (const code of ['EACCES', 'ENOTDIR']) {
    const plain = folderOf({ [`${data}/till/work.json`]: JSON.stringify(work([], { name: 'till' })) })
    const folder = withFiles(plain, {
      list: (path: string) =>
        path === data ? Promise.reject(new Error(`$.fs.list(${data}) failed: ${code}`)) : plain.$.fs.list(path),
    })
    for (const [operation, input] of [['status', { full: true }], ['doctor', {}]] as const) {
      const { text } = await call(folder, operation, input)
      expect(text).toContain(statusTexts.health)
      expect(text).toContain(`- ${data} cannot be read: `)
      expect(text).toContain(`(${code})`)
    }
  }
})

test('a work of a later orchestra is refused with the version, and no file changes', async () => {
  const later = { ...work([session('shop-1', 'old')]), format: 2, pluginVersion: '1.4.0', sessions: 'another form' }
  const given = { ...stopped(6), [`${shop}/work.json`]: JSON.stringify(later) }
  for (const [operation, input] of [
    ['begin', {}],
    ['begin', { work: 'shop' }],
    ['open', { work: 'shop', request: ['It sells coffee.'] }],
  ] as const) {
    const folder = folderOf(given)
    const { text, exitCode } = await call(folder, operation, input)
    expect(exitCode).toBe(1)
    expect(text).toContain('This work was written by orchestra 1.4.0. Update orchestra to go on with it.')
    expect(changedSince(folder, given)).toEqual([])
  }
})

test('a later form in another folder does not stop the work of this one', async () => {
  const till = { format: 2, pluginVersion: '1.4.0', workspace: '/till' }
  const folder = folderOf({ ...stopped(6), [`${data}/till/work.json`]: JSON.stringify(till) })
  const { text, exitCode } = await call(folder, 'begin', {})
  expect(exitCode).toBe(0)
  expect(text).toContain(workTexts.goesOnInSession('shop', 'shop-1', 'thorough'))
  expect(text).toContain(`- ${data}/till/work.json: This work was written by orchestra 1.4.0.`)
})

test('a helper that still runs in this process is named as at work, and its task is not to be given out again', async () => {
  const helper = (name: string): string =>
    JSON.stringify({ name, session: 'shop-1', state: 'running', report: null, agentId: `id-${name}` })
  const folder = folderOf({
    ...stopped(6),
    [held]: heldBy('me'),
    [`${shop}/agents/A.json`]: helper('A'),
    [`${shop}/agents/B.json`]: helper('B'),
    [`${shop}/agents/C.json`]: JSON.stringify({
      name: 'C',
      session: 'shop-1',
      state: 'ended',
      report: 'reports/C.1.json',
    }),
  })
  // A runs on after a clear, B died with an earlier process, and C has reported.
  const list = () => Promise.resolve([{ id: 'id-A', status: 'running' }])
  const { text } = await call({ $: standIn(folder.$, { agent: { list } }) }, 'begin', {})
  expect(text).toContain(workTexts.helpersAtWork('shop', [{ name: 'A' }]))
  expect(text).toContain(workTexts.helpers('shop', [{ name: 'B' }]))
})

test('begin names the agents of a work whose conversation is this one as cut off, and of a work another one holds, that nobody can see', async () => {
  const helper = (name: string, session: string, state: string): string =>
    JSON.stringify({ name, session, state, report: null, agentId: `id-${name}` })
  const till = work([session('till-1', 'me')], { name: 'till', kind: 'research' })
  const folder = folderOf({
    ...stopped(6),
    [`${shop}/agents/A.json`]: helper('A', 'shop-1', 'running'),
    [`${data}/till/work.json`]: JSON.stringify(till),
    [`${data}/till/agents/B.json`]: helper('B', 'till-1', 'ended'),
  })
  // This process lists A as running, and still says nothing of it: the conversation `old` holds its work.
  const list = () => Promise.resolve([{ id: 'id-A', status: 'running' }])
  const { text, exitCode } = await call(
    { $: standIn(folder.$, { agent: { list } }) },
    'begin',
    {},
  )
  expect(exitCode).toBe(0)
  expect(text).toContain(workTexts.severalWait)
  expect(text).toContain(
    'These agents of "shop" have not reported: "A". Another conversation works on "shop", so whether they still run ' +
      'cannot be seen from here.',
  )
  expect(text).toContain(workTexts.helpers('till', [{ name: 'B' }]))
  expect(text).not.toContain(workTexts.helpersAtWork('shop', [{ name: 'A' }]))
})

test('a typed start whose lift of the stop cannot be written ends with 1, and the stop stands', async () => {
  const stoppedAt = minutesAgo(1)
  const folder = folderOf({ ...stopped(6, [session('shop-1', 'old', { stoppedAt })]), [held]: heldBy('me') })
  const workPath = `${shop}/work.json`
  // Only the write that empties `stoppedAt` is refused, as where another program holds the file just then.
  const rename = async (from: string, to: string): Promise<void> => {
    const lifts =
      to === workPath &&
      readWork({ files: new Map([[workPath, folder.files.get(from) ?? '']]) }).sessions.every(
        (one) => one.stoppedAt === null,
      )
    if (lifts) throw new Error(`EBUSY: resource busy or locked, rename '${from}' -> '${to}' failed: EBUSY`)
    await folder.$.fs.rename(from, to)
  }
  const { exitCode, text } = await call(withFiles(folder, { rename }), 'begin', {})
  expect(exitCode).toBe(1)
  expect(text).not.toContain('did not finish')
  expect(readWork(folder).sessions[0]?.stoppedAt).toBe(stoppedAt)
})

test('a damaged record of a work is named with its place, and how it is mended and what comes then', async () => {
  const cut = JSON.stringify(work([session('shop-1', 'old')]), null, 2).replace('"shop",', '"shop"')
  const place = `${shop}/work.json: this is not valid JSON (line 4, character 3)`
  const page = 'https://github.com/felzab/orchestra/blob/main/docs/state.md#mending-a-file'
  const how = `${page} says how a damaged file is repaired; then type the command again`
  const begun = await call(folderOf({ ...stopped(6), [`${shop}/work.json`]: cut }), 'begin', {})
  expect(begun.text).toContain(`${how}:\n- ${place}`)
  const others = await call(folderOf({ [`${shop}/work.json`]: cut }), 'open', { work: 'shop', request: ['It sells coffee.'] })
  expect(others.text).toContain(place.replace(': this', ' cannot be read: this'))
  expect(others.text).toContain(how)
})

// Both

test("where git refuses to read the folder begin shows git's words, and open makes no work that builds", async () => {
  const words = 'fatal: detected dubious ownership\nadd an exception'
  const git: Programs = () => ({ exitCode: 128, stdout: '', stderr: words })
  const folder = folderOf({}, {}, git)
  const { text, exitCode } = await call(folder, 'begin', {})
  expect(exitCode).toBe(0)
  expect(text).toContain('> fatal: detected dubious ownership\n> add an exception')
  const refused = await call(folder, 'open', { ...newShop, kind: 'build' })
  expect(refused.exitCode).toBe(1)
  // No full stop stands behind git's own line, which may be a command to copy.
  expect(refused.text).toContain('> fatal: detected dubious ownership\n> add an exception\n\nOnce git reads the folder')
  expect(folder.steps).toEqual([])
  expect((await call(folder, 'open', newShop)).exitCode).toBe(0)
})

test('where the masking breaks the person hears of it once', async () => {
  const folder = folderOf()
  const redact = () => Promise.reject(new Error('it broke'))
  const $ = standIn(folder.$, { session: { redact } })
  const { text, exitCode } = await call({ $ }, 'open', newShop)
  expect(exitCode).toBe(0)
  expect(text.split('Orchestra had a fault of its own')).toHaveLength(2)
})

test("each line of git's words is quoted, also after a line separator or a next line", () => {
  expect(workTexts.gitRefusal('one\u2028two\u0085three\r\nfour\rfive')).toBe(
    'Git would not read this folder. It said:\n> one\n> two\n> three\n> four\n> five',
  )
})
