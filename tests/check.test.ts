// The verdict at `tool.check`: the one rule for every `allow` of orchestra's, the places an agent of orchestra's reads and
// writes outside its tree, and a fault, which leaves Claude Code's own verdict standing.
import type { AgentInfo, EngineInterface, ToolCheckInput, ToolCheckResult } from 'claude-code'
import { expect, mock, test } from 'claude-code/testing'
import { answerCheck } from '../mod/events/check.ts'
import { answerFrom, data, faultsIn, held, makeCaller, me, worked } from './caller.ts'

const work = `${data}/shop`
const session = '/home/ada/.cache/orchestra/shop/shop-1'
const scratch = `${session}/scratch/S7-EXERCISE`
const root = '/plugins/orchestra'
/** A folder a link in the work's folder leads to. */
const elsewhere = '/elsewhere'

/** A file in each place, so that each folder stands as it does once an agent works. */
const placed = {
  [`${work}/briefs/S7-EXERCISE.md`]: '',
  [`${session}/captures/home.png`]: '',
  [`${scratch}/notes.md`]: '',
  [`${session}/scratch/S7-BUILD/notes.md`]: '',
  [`${root}/guide/method.md`]: '',
  [`${root}/jobs/exercise.md`]: '',
  [`${root}/checklists/web.md`]: '',
  [`${elsewhere}/secret.txt`]: '',
}

/** The same places on Windows, where the home folder is `C:\Users\Ada` and every root stands on drive `C:`. */
const onWindows = (path: string): string =>
  path.replace(/^\/home\/ada(?=\/)/, 'C:/Users/Ada').replace(/^\/(?=plugins\/|elsewhere\/)/, 'C:/')

/** Where a link leads: `link` in the work's folder elsewhere, and a second name of the plugin's folder to it. */
const links: Readonly<Record<string, string>> = { [`${work}/link`]: elsewhere, '/plugins/linked': root }

const agentOf = (id: string, type: string, name: string): AgentInfo =>
  ({ id, type, name, description: name, status: 'running', kind: 'local_agent' }) as unknown as AgentInfo

const runner = agentOf('a1', 'orchestra:runner', 'S7-EXERCISE')

/** What the spawn of an agent of the work `shop` notes of it. */
const indexOf = (agentId: string, type: string, name: string, work = 'shop') => ({
  agentId,
  workspace: '/shop',
  work,
  name,
  type,
  session: `${work}-1`,
  conversation: me,
  dispatchedAt: '2026-01-02T03:04:05+00:00',
})
const helper = agentOf('a2', 'general-purpose', 'S7-EXERCISE')

interface Checked {
  readonly verdict: ToolCheckResult
  /** Each call that reached `goOn`. */
  readonly beneath: readonly ToolCheckInput[]
  /** How often `$.agent.list()` was asked. */
  readonly listed: number
  /** How many files in `started/` were read. */
  readonly startedRead: number
}

interface Setting {
  readonly beneath?: ToolCheckResult
  readonly agents?: readonly AgentInfo[]
  /** `null` for the coordinator's own call, which carries no `agentId`. */
  readonly agentId?: string | null
  readonly platform?: 'linux' | 'windows'
  /** The plugin's folder as `$.plugin.root` gives it. */
  readonly pluginRoot?: string
  /** A folder whose look the person's rules refuse: Claude Code answers it as unknown, with no `realPath`. */
  readonly refused?: string
  /** Links beside those every check has. */
  readonly linked?: Readonly<Record<string, string>>
  /** Where the cache folder's files really lie, which `~/.cache` then links to. */
  readonly cacheAt?: string
  /** The agents the spawn noted besides the listed ones of orchestra's, by their ids, `null` for a file that cannot be read. */
  readonly index?: Readonly<Record<string, object | null>>
  /** Files beside those every check has, or in their place. */
  readonly files?: Readonly<Record<string, string>>
  /** The work this conversation held, where the folder's file names another one now. */
  readonly heldWork?: string
}

/** Checks one call of the agent `a1`, a runner of orchestra's unless `agents` says otherwise, over `beneath`. */
async function check(
  tool: string,
  input: Record<string, unknown>,
  {
    beneath = { decision: 'ask' },
    agents = [runner],
    agentId = 'a1',
    platform = 'linux',
    pluginRoot = platform === 'windows' ? onWindows(root) : root,
    refused,
    linked = {},
    cacheAt,
    index = {},
    files: more = {},
    heldWork,
  }: Setting = {},
): Promise<Checked> {
  const isWindows = platform === 'windows'
  const cache = '/home/ada/.cache'
  const leads: Readonly<Record<string, string>> = {
    ...links,
    ...linked,
    ...(cacheAt === undefined ? {} : { [cache]: cacheAt }),
  }
  // Where each agent of orchestra's the list names was started, as its spawn noted it, and those `index` adds.
  const own = agents.filter(({ type }) => type.startsWith('orchestra:'))
  const noted: Record<string, object | null> = Object.fromEntries(
    own.map((agent) => [agent.id, indexOf(agent.id, agent.type, agent.name ?? '')]),
  )
  const started = Object.entries({ ...noted, ...index }).map(([id, value]): [string, string] => [
    `${data}/started/${id}.json`,
    JSON.stringify(value),
  ])
  const given = Object.entries({ ...worked(me).files, ...placed, ...Object.fromEntries(started), ...more })
  const placeOf = (path: string): string =>
    isWindows ? onWindows(path) : cacheAt === undefined ? path : path.replace(`${cache}/`, `${cacheAt}/`)
  const files = Object.fromEntries(given.map(([path, text]) => [placeOf(path), text]))
  const env: Record<string, string> = isWindows ? { USERPROFILE: 'C:\\Users\\Ada' } : { HOME: '/home/ada' }
  const engine = makeCaller({ files, env, platform })
  if (heldWork !== undefined) engine.state.set('heldWork', heldWork)
  let listed = 0
  let startedRead = 0
  const { stat, list, read } = engine.$.fs
  // A drive's letter answers to either case, as on Windows.
  const onDisk = (path: string): string => path.replace(/^[a-z]:/, (drive) => drive.toUpperCase())
  const $ = {
    ...engine.$,
    agent: {
      list: () => {
        listed += 1
        return Promise.resolve(agents)
      },
    },
    plugin: { root: pluginRoot },
    fs: {
      ...engine.$.fs,
      read: (path: string) => {
        if (path.includes('/started/')) startedRead += 1
        return read(onDisk(path))
      },
      list: (path: string) => list(onDisk(path)),
      stat: async (path: string) => {
        if (refused !== undefined && (path === refused || path.startsWith(`${refused}/`))) {
          return { kind: 'other', size: 0, mtimeMs: 0, isLink: true }
        }
        const link = Object.keys(leads).find((one) => path === one || path.startsWith(`${one}/`))
        const real = onDisk(link === undefined ? path : path.replace(link, leads[link] ?? link))
        return { ...(await stat(real)), realPath: real }
      },
    },
  } as unknown as EngineInterface
  const calls: ToolCheckInput[] = []
  // The coordinator's own call carries no `agentId`.
  const e = agentId === null ? { tool, input } : { tool, input, agentId }
  const verdict = await answerCheck($, e, {
    signal: new AbortController().signal,
    budget: { remainingMs: 40_000 },
    know: () => undefined,
    goOn: (call) => {
      calls.push(call)
      return Promise.resolve(beneath)
    },
  })
  return { verdict, beneath: calls, listed, startedRead }
}

const allowed: ToolCheckResult = { decision: 'allow' }
const asked: ToolCheckResult = { decision: 'ask' }
const brief = { file_path: `${work}/briefs/S7-EXERCISE.md` }

// The one rule

test("orchestra's allow stands only over an ask that names nobody's own question", async () => {
  expect((await check('Read', brief)).verdict).toEqual(allowed)
  for (const beneath of [
    { decision: 'ask', rule: 'Read(//home/ada/.local/share/**)' },
    { decision: 'ask', hook: 'PreToolUse' },
    { decision: 'ask', setting: 'permissions.blockReadsOutsideWorkingDirectories' },
    { decision: 'ask', plugin: 'guard@market' },
    { decision: 'deny', reason: 'a deny rule', rule: 'Read(//home/ada/**)' },
    { decision: 'deny' },
    { decision: 'allow', rule: 'Read' },
  ] as const) {
    expect((await check('Read', brief, { beneath })).verdict).toEqual(beneath)
  }
})

test("each verdict that is not orchestra's allow is the one goOn gave, which the call reaches once", async () => {
  for (const { beneath, agents } of [
    { beneath: { decision: 'ask', hook: 'PreToolUse' }, agents: [runner] },
    { beneath: { decision: 'deny', rule: 'Read(//home/ada/**)' }, agents: [runner] },
    { beneath: { decision: 'ask' }, agents: [helper] },
  ] as const) {
    const checked = await check('Read', brief, { beneath, agents })
    expect(checked.beneath).toEqual([{ tool: 'Read', input: brief, agentId: 'a1' }])
    expect(checked.verdict).toBe(beneath)
  }
})

// The reads

test('a runner reads, searches and lists the three places by their absolute paths', async () => {
  const places = [work, session, `${root}/guide`, `${root}/jobs`, `${root}/checklists`]
  for (const folder of places) {
    for (const [tool, input] of [
      ['Read', { file_path: `${folder}/any.md` }],
      ['Grep', { pattern: 'tool.check', path: folder }],
      ['Glob', { pattern: '**/*.md', path: folder }],
    ] as const) {
      expect([tool, folder, (await check(tool, input)).verdict]).toEqual([tool, folder, allowed])
    }
  }
  expect((await check('Read', { file_path: `${session}/captures/home.png` })).verdict).toEqual(allowed)
})

test('a path that leaves the places by .. or by a link, or a pattern that can, is asked about', async () => {
  for (const [tool, input] of [
    ['Read', { file_path: `${work}/../other/request.md` }],
    ['Read', { file_path: `${work}/link/secret.txt` }],
    ['Grep', { pattern: 'key', path: `${work}/link` }],
    ['Read', { file_path: `${root}/mod/index.ts` }],
    ['Glob', { pattern: '/elsewhere/*', path: work }],
    ['Glob', { pattern: 'C:/elsewhere/*', path: work }],
    ['Glob', { pattern: '\\elsewhere\\*', path: work }],
    ['Glob', { pattern: '../**', path: work }],
    ['Glob', { pattern: '**/*.md' }],
    ['Read', { file_path: 'briefs/S7-EXERCISE.md' }],
  ] as const) {
    expect([tool, input, (await check(tool, input)).verdict]).toEqual([tool, input, asked])
  }
})

test('on Windows a path with its drive and backslashes is read where it lands, and any other form is asked about', async () => {
  const windows = { platform: 'windows' } as const
  const folder = onWindows(work).replaceAll('/', '\\')
  for (const [tool, input] of [
    ['Read', { file_path: `${folder}\\briefs\\S7-EXERCISE.md` }],
    ['Read', { file_path: `c${folder.slice(1)}\\briefs\\S7-EXERCISE.md` }],
    ['Grep', { pattern: 'tool.check', path: folder }],
    ['Glob', { pattern: '**\\*.md', path: folder }],
  ] as const) {
    expect([tool, input, (await check(tool, input, windows)).verdict]).toEqual([tool, input, allowed])
  }
  for (const [tool, input] of [
    // Git Bash's spelling of the same file, which Claude Code's tools need not read so.
    ['Read', { file_path: `/c${onWindows(work).slice(2)}/briefs/S7-EXERCISE.md` }],
    ['Read', { file_path: 'briefs\\S7-EXERCISE.md' }],
    ['Glob', { pattern: 'C:\\elsewhere\\*', path: folder }],
    ['Glob', { pattern: 'c:/elsewhere/*', path: folder }],
    ['Glob', { pattern: '..\\..\\**', path: folder }],
  ] as const) {
    expect([tool, input, (await check(tool, input, windows)).verdict]).toEqual([tool, input, asked])
  }
})

test("each place is compared in the asked path's spelling, as where the plugin's folder is reached by a link", async () => {
  const linked = { pluginRoot: '/plugins/linked' }
  expect((await check('Read', { file_path: `${root}/guide/method.md` }, linked)).verdict).toEqual(allowed)
  expect((await check('Read', { file_path: '/plugins/linked/guide/method.md' }, linked)).verdict).toEqual(allowed)
})

test('a place whose look is refused admits nothing and takes nothing from the others', async () => {
  const refused = { refused: `${root}/jobs` }
  expect((await check('Read', brief, refused)).verdict).toEqual(allowed)
  // A refused place admits nothing in its stead.
  expect((await check('Read', { file_path: `${elsewhere}/secret.txt` }, refused)).verdict).toEqual(asked)
})

test("a shell command, another agent's call and the coordinator's are left as Claude Code answers", async () => {
  const shell = await check('Bash', { command: `cat ${work}/briefs/S7-EXERCISE.md` })
  const helped = await check('Read', brief, { agents: [helper], agentId: 'a2' })
  const coordinator = await check('Read', brief, { agentId: null })
  expect([shell.verdict, helped.verdict, coordinator.verdict]).toEqual([asked, asked, asked])
  // `tool.check` runs for every call of the conversation, so one of another agent costs a look at the list and no file.
  expect([shell.listed, helped.listed, coordinator.listed]).toEqual([1, 1, 0])
  expect([shell.startedRead, helped.startedRead, coordinator.startedRead]).toEqual([0, 0, 0])
})

test("a change of a notebook in an agent's own scratch folder is left as Claude Code answers", async () => {
  expect((await check('NotebookEdit', { notebook_path: `${scratch}/till.ipynb` })).verdict).toEqual(asked)
})

// Which agent of orchestra's, and of which work

test('an agent the list does not name reads and writes its own places by what its spawn noted, and one of another type none', async () => {
  const unlisted = { agents: [], index: { a1: indexOf('a1', 'orchestra:runner', 'S7-EXERCISE') } }
  expect((await check('Read', brief, unlisted)).verdict).toEqual(allowed)
  expect((await check('Write', { file_path: `${scratch}/notes.md` }, unlisted)).verdict).toEqual(allowed)
  // The list's type decides where it names the id.
  const other = { agents: [agentOf('a1', 'general-purpose', 'S7-EXERCISE')], index: unlisted.index }
  expect((await check('Read', brief, other)).verdict).toEqual(asked)
})

test('where what the spawn noted cannot be read, the rule fails, so that Claude Code asks and one fault is recorded', async ($, on) => {
  const engine = makeCaller({ files: { ...worked(me).files, ...placed, [`${data}/started/a1.json`]: '{' } })
  answerFrom(engine, on, me)
  mock.env(on, { HOME: '/home/ada' })
  mock.clock(on, { now: Date.UTC(2026, 0, 2, 3, 4, 5) })
  on('tool.check', () => ({ decision: 'ask' as const }))
  on('agent.list', () => ({ value: [] }))
  const checked = await $.tool.check({ tool: 'Read', input: brief, agentId: 'a1' })
  expect(checked.decision).toBe('ask')
  expect(faultsIn(engine)).toHaveLength(1)
})

test('after the conversation opened another work in the folder, an agent of the first reads and writes its own places alone', async () => {
  const till = `${data}/till`
  const switched = {
    files: {
      [held]: JSON.stringify({ conversation: me, title: 'till-1', work: 'till' }),
      [`${till}/briefs/S7-EXERCISE.md`]: '',
    },
  }
  expect((await check('Read', brief, switched)).verdict).toEqual(allowed)
  expect((await check('Write', { file_path: `${scratch}/notes.md` }, switched)).verdict).toEqual(allowed)
  expect((await check('Read', { file_path: `${till}/briefs/S7-EXERCISE.md` }, switched)).verdict).toEqual(asked)
  const tillScratch = '/home/ada/.cache/orchestra/till/till-1/scratch/S7-EXERCISE/notes.md'
  expect((await check('Write', { file_path: tillScratch }, switched)).verdict).toEqual(asked)
})

test('an agent of a work another conversation took reads and writes none of its places', async () => {
  const taken = { files: worked('other').files, heldWork: 'shop' }
  expect((await check('Read', brief, taken)).verdict).toEqual(asked)
  expect((await check('Write', { file_path: `${scratch}/notes.md` }, taken)).verdict).toEqual(asked)
})

test('after a clear, an agent reads its places while the folder names the conversation that sent it out, and not after', async () => {
  const sentBefore = { ...indexOf('a1', 'orchestra:runner', 'S7-EXERCISE'), conversation: 'before-the-clear' }
  const cleared = (holder: string) => ({ agents: [], index: { a1: sentBefore }, files: worked(holder).files })
  expect((await check('Read', brief, cleared('before-the-clear'))).verdict).toEqual(allowed)
  expect((await check('Read', brief, cleared('third'))).verdict).toEqual(asked)
  expect((await check('Write', { file_path: `${scratch}/notes.md` }, cleared('third'))).verdict).toEqual(asked)
})

// The scratch folder

test('an agent changes files in its own scratch folder, and in no other', async () => {
  for (const tool of ['Edit', 'Write']) {
    expect((await check(tool, { file_path: `${scratch}/notes.md` })).verdict).toEqual(allowed)
    expect((await check(tool, { file_path: `${scratch}/new/draft.md` })).verdict).toEqual(allowed)
    expect((await check(tool, { file_path: `${session}/scratch/S7-BUILD/notes.md` })).verdict).toEqual(asked)
    expect((await check(tool, { file_path: `${work}/briefs/S7-EXERCISE.md` })).verdict).toEqual(asked)
  }
})

test("a folder whose name goes on where the agent's own ends, as the next agent's of its job does, stays closed", async () => {
  expect((await check('Write', { file_path: `${scratch}-2/notes.md` })).verdict).toEqual(asked)
  expect((await check('Read', { file_path: `${work}-2/briefs/S7-EXERCISE.md` })).verdict).toEqual(asked)
})

test('a scratch folder that is itself a link, or stands below one, admits no write to where it leads', async () => {
  const secret = { file_path: `${scratch}/secret.txt` }
  const atScratch: Readonly<Record<string, string>> = { [scratch]: elsewhere }
  const aboveScratch: Readonly<Record<string, string>> = { [`${session}/scratch`]: elsewhere }
  for (const linked of [atScratch, aboveScratch]) {
    expect([linked, (await check('Write', secret, { linked })).verdict]).toEqual([linked, asked])
  }
})

test('the cache folder reached by a link keeps the scratch folder and the session folder open', async () => {
  const moved = { cacheAt: '/disk/cache' }
  expect((await check('Write', { file_path: `${scratch}/notes.md` }, moved)).verdict).toEqual(allowed)
  expect((await check('Read', { file_path: `${session}/captures/home.png` }, moved)).verdict).toEqual(allowed)
})

test('an agent whose name would lead out of its scratch folder writes nowhere above it', async () => {
  for (const name of ['..', 'S7/../..', '']) {
    const agents = [agentOf('a1', 'orchestra:runner', name)]
    for (const file of [`${session}/captures/home.png`, `${session}/scratch/S7-BUILD/notes.md`]) {
      expect([name, file, (await check('Write', { file_path: file }, { agents })).verdict]).toEqual([name, file, asked])
    }
  }
})

// The fault

test("where the rule throws, Claude Code's own verdict stands and one fault is recorded", async ($, on) => {
  const engine = makeCaller(worked(me))
  answerFrom(engine, on, me)
  mock.env(on, { HOME: '/home/ada' })
  mock.clock(on, { now: Date.UTC(2026, 0, 2, 3, 4, 5) })
  on('tool.check', () => ({ decision: 'ask' as const }))
  // A list that is none breaks the rule. A refused call would be no fault of orchestra's.
  on('agent.list', () => ({ value: null as unknown as [] }))
  const checked = await $.tool.check({ tool: 'Read', input: brief, agentId: 'a1' })
  expect(checked.decision).toBe('ask')
  expect(faultsIn(engine)).toHaveLength(1)
})
