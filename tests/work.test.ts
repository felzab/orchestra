import type { EngineInterface } from 'claude-code'
import { expect, test } from 'claude-code/testing'
import { keyOf } from '../mod/core/paths.ts'
import type { Plan, PlannedSession, Session, Work } from '../mod/core/records.ts'
import { timeAt } from '../mod/core/time.ts'
import type { Answer, JsonObject } from '../mod/core/types.ts'
import { forget } from '../mod/io/store.ts'
import { answerCall, type Run } from '../mod/ops/do.ts'
import { makeRegistry } from '../mod/ops/registry.ts'
import { secretStrings } from '../mod/text/secrets.ts'
import { workSteps, workTexts } from '../mod/text/work.ts'
import { type Engine, type Given, makeEngine } from './engine.ts'

const now = Date.UTC(2026, 0, 2, 3, 4, 5)
const data = '/home/ada/.local/share/orchestra'
const heldPath = `${data}/held/${await keyOf('/shop')}.json`
const shop = `${data}/shop`
const before = timeAt(now - 86_400_000)

// The calls, as the dispatch makes them

interface Folder extends Engine {
  readonly $: EngineInterface
  /** What was asked of git and of the preconditions' programs. */
  readonly ran: (readonly string[])[]
}

/** What a program prints and ends with; `null` for one that does not start. */
type Programs = (argv: readonly string[]) => { readonly exitCode: number; readonly stdout: string } | null

/** A folder `/shop` in which the conversation `me` runs, with no git unless `programs` says otherwise. */
function folderOf(files: Given['files'] = {}, given: Given = {}, programs: Programs = () => null): Folder {
  // The store keeps what it last wrote in the module, where the test before may have left something.
  for (const name of ['shop', 'till', 'cafe']) forget(`${data}/${name}`)
  const engine = makeEngine({
    now,
    conversation: 'me',
    env: { HOME: '/home/ada' },
    ...given,
    files: { '/shop/a.txt': '', '/plugin/.claude-plugin/plugin.json': '{"version":"1.0.0"}', ...files },
  })
  const ran: (readonly string[])[] = []
  const $ = {
    ...engine.$,
    plugin: { name: 'orchestra', root: '/plugin' },
    session: { ...engine.$.session, redact: (text: string) => Promise.resolve(text) },
    process: {
      run: (argv: readonly string[]) => {
        ran.push(argv)
        const answer = programs(argv)
        return answer === null
          ? Promise.reject(new Error(`$.process.run(${argv[0] ?? ''}) failed to start: ENOENT`))
          : Promise.resolve({ stderr: '', ...answer })
      },
    },
  } as unknown as EngineInterface
  return { ...engine, $, ran }
}

const run: Run = { signal: new AbortController().signal, know: () => undefined }

/** A call the person typed, or one with another origin. */
const call = ({ $ }: Pick<Folder, '$'>, operation: string, input: JsonObject, origin = 'composer'): Promise<Answer> =>
  answerCall($, makeRegistry($), { operation, input, caller: 'person', agentId: null, origin }, run)

const readWork = ({ files }: Pick<Engine, 'files'>, name = 'shop'): Work =>
  JSON.parse(files.get(`${data}/${name}/work.json`) ?? 'null') as Work
const readPlan = ({ files }: Pick<Engine, 'files'>): Plan =>
  JSON.parse(files.get(`${shop}/plan.json`) ?? 'null') as Plan
const readHeld = ({ files }: Pick<Engine, 'files'>): unknown => JSON.parse(files.get(heldPath) ?? 'null')
const logOf = ({ files }: Pick<Engine, 'files'>, work = 'shop'): { kind: string; session: string }[] =>
  (files.get(`${data}/${work}/log/0001.jsonl`) ?? '')
    .split('\n')
    .filter((line) => line !== '')
    .map((line) => JSON.parse(line) as { kind: string; session: string })
const kindsOf = (folder: Pick<Engine, 'files'>): string[] => logOf(folder).map(({ kind }) => kind)

// The files

const session = (name: string, conversation: string, over: Partial<Session> = {}): Session => ({
  number: 1,
  name,
  branch: null,
  base: null,
  conversations: [{ id: conversation, title: null, since: before }],
  start: before,
  end: null,
  account: null,
  way: 'full',
  wayReason: null,
  changedLinesAtOpen: null,
  unchecked: false,
  ...over,
})

const work = (sessions: readonly Session[], over: Partial<Work> = {}): Work => ({
  format: 1,
  name: 'shop',
  kind: 'build',
  workspace: '/shop',
  remote: null,
  capabilities: { git: null, remote: null, publish: null, browser: null, gh: null, ci: null },
  pluginVersion: '1.0.0',
  createdAt: before,
  confirmed: before,
  copiedFrom: null,
  sentOn: null,
  end: null,
  sessions,
  ...over,
})

const planned = (name: string, over: Partial<PlannedSession> = {}): PlannedSession => ({
  number: 1,
  name,
  state: 'planned',
  specification: null,
  preconditions: [],
  ...over,
})
const plan = (...sessions: readonly PlannedSession[]): Plan => ({ format: 1, sessions })

const heldBy = (conversation: string, name = 'shop'): string =>
  JSON.stringify({ conversation, title: 'Booking 2', work: name })

/** One ended session of `old`'s, and the next one planned. */
const betweenSessions = (): Record<string, string> => ({
  [heldPath]: heldBy('old'),
  [`${shop}/work.json`]: JSON.stringify(work([session('shop-1', 'old', { end: before })])),
  [`${shop}/plan.json`]: JSON.stringify(plan(planned('shop-1', { state: 'ended' }), planned('shop-2'))),
})

// `open`, a new work

const newShop = { work: 'shop', kind: 'build', request: ['Make a shop.', 'It sells\ntea, e.g. green.'] }

test('a new work is written whole, with the request in the words of the person', async () => {
  const folder = folderOf()
  const answer = await call(folder, 'open', { ...newShop, way: 'small', wayReason: 'It is one page.' })
  expect(answer).toEqual({ text: workTexts.opened('shop-1', 'shop', shop), exitCode: 0 })
  const at = timeAt(now)
  expect(readWork(folder)).toEqual(
    work(
      [
        session('shop-1', 'me', {
          start: at,
          way: 'small',
          wayReason: 'It is one page.',
          conversations: [{ id: 'me', title: null, since: at }],
        }),
      ],
      { createdAt: at, confirmed: at },
    ),
  )
  expect(folder.files.get(`${shop}/request.md`)).toBe('1. Make a shop.\n2. It sells tea, e.g. green.\n')
  expect(readHeld(folder)).toEqual({ conversation: 'me', title: null, work: 'shop' })
  expect(logOf(folder)).toMatchObject([{ kind: 'opened', session: 'shop-1' }])
})

test('a session works in the full way unless told otherwise, and one that plans is named for it', async () => {
  const folder = folderOf()
  await call(folder, 'open', { ...newShop, kind: 'plan' })
  expect(readWork(folder).sessions).toMatchObject([{ name: 'shop-plan', way: 'full', wayReason: null }])
})

test('fields that make neither a new work nor a planned session are malformed and change nothing', async () => {
  const { request, kind } = newShop
  const inputs: JsonObject[] = [{}, { kind }, { request }, { session: 'shop-1', kind }, { session: 'shop-1', request }]
  for (const input of inputs) {
    const folder = folderOf()
    const answer = await call(folder, 'open', { work: 'shop', ...input })
    expect(answer.exitCode).toBe(2)
    expect(folder.steps).toEqual([])
  }
})

test('a name that is taken is refused and nothing is written', async () => {
  const git: Programs = (argv) => ({ exitCode: 0, stdout: argv.includes('refs/heads') ? 'shop-3\n' : '' })
  const cases: [Folder, JsonObject, string][] = [
    [folderOf(), { ...newShop, work: 'Shop!' }, '"Shop!" cannot be'],
    [folderOf({ [`${shop}/work.json`]: JSON.stringify(work([])) }), newShop, 'already a work named "shop"'],
    [folderOf({ [`${shop}/request.md`]: '1. Mine.\n' }), newShop, 'not a work of this version'],
    [folderOf({}, {}, git), newShop, 'a branch "shop-3"'],
  ]
  for (const [folder, input, said] of cases) {
    const answer = await call(folder, 'open', input)
    expect(answer.exitCode).toBe(1)
    expect(answer.text).toContain(said)
    expect(folder.steps).toEqual([])
  }
})

test('a second call in the same conversation makes no second session', async () => {
  const folder = folderOf()
  await call(folder, 'open', newShop)
  const files = [...folder.files]
  expect(await call(folder, 'open', newShop)).toEqual({
    text: workTexts.openAlready('shop-1', 'shop'),
    exitCode: 0,
  })
  expect([...folder.files]).toEqual(files)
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

/** Lets so many files come to stand, and fails every step after that, as a kill would. */
function killedAfter({ $ }: Folder, count: number): Pick<Folder, '$'> {
  let left = count
  const unlessDead = <T>(work: () => Promise<T>): Promise<T> =>
    left > 0 ? work() : Promise.reject(new Error('the process is gone'))
  const fs = {
    ...$.fs,
    write: (path: string, text: string) => unlessDead(() => $.fs.write(path, text)),
    rename: (from: string, to: string) =>
      unlessDead(async () => {
        await $.fs.rename(from, to)
        left -= 1
      }),
    remove: (path: string) => unlessDead(() => $.fs.remove(path)),
  }
  return { $: { ...$, fs } as unknown as EngineInterface }
}

test('a new work that was cut short at any step is none or a whole one, and a second call completes it', async () => {
  const stands: boolean[] = []
  for (const count of [0, 1, 2, 3]) {
    const first = folderOf()
    const broken = await call(killedAfter(first, count), 'open', newShop)
    expect(broken.exitCode).toBe(1)
    expect(broken.text).toContain("Make the work's folder in the data root")
    const isThere = first.files.has(`${shop}/work.json`)
    stands.push(isThere)
    if (isThere) expect(first.files.has(`${shop}/request.md`)).toBe(true)

    // The conversation is continued in a new process, which remembers nothing.
    const second = folderOf(Object.fromEntries(first.files))
    expect((await call(second, 'open', newShop)).exitCode).toBe(0)
    expect(readWork(second).sessions).toMatchObject([{ name: 'shop-1', end: null }])
    expect(second.files.get(`${shop}/request.md`)).toBe('1. Make a shop.\n2. It sells tea, e.g. green.\n')
    expect(kindsOf(second)).toEqual(['opened'])
  }
  expect(stands).toEqual([false, false, false, true])
})

test('a step that breaks is named', async () => {
  const answer = await call(killedAfter(folderOf(), 1), 'open', newShop)
  expect(answer.text).toContain(`It broke at this step: ${workSteps.writeRequest}.`)
})

test('a file another program holds ends the call with 1 and its name', async () => {
  const folder = folderOf()
  folder.holdFile(`${shop}/work.json`, 'EPERM', 1000)
  const answer = await call(folder, 'open', newShop)
  expect(answer.exitCode).toBe(1)
  expect(answer.text).toContain(`${shop}/work.json`)
  expect(answer.text).toContain('not saved yet')
})

// `open`, a planned session

test('a planned session gets its record, and the plan says that it runs', async () => {
  const folder = folderOf({ ...betweenSessions() })
  const answer = await call(folder, 'open', { work: 'shop', session: 'shop-2', way: 'small' })
  expect(answer.exitCode).toBe(0)
  expect(answer.text).toEndWith(workTexts.opened('shop-2', 'shop', shop))
  const { sessions } = readWork(folder)
  expect(sessions).toEqual([
    session('shop-1', 'old', { end: before }),
    session('shop-2', 'me', {
      number: 2,
      way: 'small',
      start: timeAt(now),
      conversations: [{ id: 'me', title: null, since: timeAt(now) }],
    }),
  ])
  expect(readPlan(folder).sessions.map(({ state }) => state)).toEqual(['ended', 'running'])
  expect(logOf(folder)).toMatchObject([{ kind: 'opened', session: 'shop-2' }])
  expect(folder.files.has(`${shop}/request.md`)).toBe(false)

  const files = [...folder.files]
  expect(await call(folder, 'open', { work: 'shop', session: 'shop-2' })).toEqual({
    text: workTexts.openAlready('shop-2', 'shop'),
    exitCode: 0,
  })
  expect([...folder.files]).toEqual(files)
})

test('a planned session that was cut short at any step is completed by a second call', async () => {
  for (const count of [0, 1, 2, 3]) {
    const first = folderOf({ ...betweenSessions() })
    expect((await call(killedAfter(first, count), 'open', { work: 'shop', session: 'shop-2' })).exitCode).toBe(1)
    const second = folderOf(Object.fromEntries(first.files))
    expect((await call(second, 'open', { work: 'shop', session: 'shop-2' })).exitCode).toBe(0)
    expect(readWork(second).sessions.map(({ name }) => name)).toEqual(['shop-1', 'shop-2'])
    expect(readPlan(second).sessions[1]?.state).toBe('running')
    expect(kindsOf(second)).toEqual(['opened'])
  }
})

test('a session that cannot be opened is refused with the reason, and no file changes', async () => {
  const files = betweenSessions()
  const ended = { at: before, how: 'done' } as const
  const openOne = JSON.stringify(work([session('shop-1', 'me')]))
  const cases: [Record<string, string>, JsonObject, string][] = [
    [files, { work: '../shop', session: 'shop-2' }, 'cannot be a work'],
    [files, { work: 'till', session: 'till-2' }, workTexts.noWork('till')],
    [files, { work: 'shop', session: 'shop-1' }, workTexts.sessionOver('shop-1')],
    [files, { work: 'shop', session: 'shop-9' }, workTexts.notPlanned('shop-9', ['shop-2'])],
    // A kill can come between the end of a session's record and its state in the plan.
    [
      { ...files, [`${shop}/plan.json`]: JSON.stringify(plan(planned('shop-1'))) },
      { work: 'shop', session: 'shop-1' },
      workTexts.sessionOver('shop-1'),
    ],
    [
      { ...files, [heldPath]: heldBy('me'), [`${shop}/work.json`]: openOne },
      { work: 'shop', session: 'shop-2' },
      workTexts.otherOpen('shop-1'),
    ],
    [
      { ...files, [`${shop}/work.json`]: JSON.stringify(work([], { end: ended })) },
      { work: 'shop', session: 'shop-2' },
      workTexts.workEnded('shop'),
    ],
    [
      { ...files, [`${shop}/work.json`]: JSON.stringify(work([], { workspace: '/elsewhere' })) },
      { work: 'shop', session: 'shop-2' },
      workTexts.elsewhere('shop', '/elsewhere'),
    ],
  ]
  for (const [given, input, reason] of cases) {
    const folder = folderOf({ ...given })
    const answer = await call(folder, 'open', input)
    expect(answer.exitCode).toBe(1)
    expect(answer.text).toContain(reason)
    // The dispatch notes the refusal in the log where this conversation holds the folder.
    expect(folder.steps.filter((one) => !one.includes('/log/'))).toEqual([])
  }
})
