// The verdict at `tool.check`: the one rule for every `allow` of orchestra's, the places an agent of orchestra's reads and
// writes outside its tree, and a fault, which leaves Claude Code's own verdict standing.
import type { AgentInfo, ToolCheckInput, ToolCheckResult } from 'claude-code'
import { expect, test } from 'claude-code/testing'
import type { Work } from '../mod/core/records.ts'
import { answerCheck } from '../mod/events/check.ts'
import { messageTexts } from '../mod/text/messages.ts'
import { agentFiles, answerFrom, at, cache, data, faultsIn, makeCaller, me, run, worked, workRecord } from './caller.ts'
import { loadLimit, standIn } from './engine.ts'

const work = `${data}/shop`
const session = '/home/ada/.cache/orchestra/shop/shop-1'
const scratch = `${session}/scratch/CHECK`
const root = '/plugins/orchestra'
/** A folder a link in the work's folder leads to. */
const elsewhere = '/elsewhere'

/** A file in each place, so that each folder stands as it does once an agent works. */
const placed = {
  [`${work}/briefs/CHECK.md`]: '',
  [`${session}/captures/home.png`]: '',
  [`${scratch}/notes.md`]: '',
  [`${session}/scratch/CHECK-2/notes.md`]: '',
  [`${root}/guide/asking.md`]: '',
  [`${elsewhere}/secret.txt`]: '',
}

/** The same places on Windows, where the home folder is `C:\Users\Ada` and every root stands on drive `C:`. */
const onWindows = (path: string): string =>
  path.replace(/^\/home\/ada(?=\/)/, 'C:/Users/Ada').replace(/^\/(?=plugins\/|elsewhere\/)/, 'C:/')

/** Where a link leads: `link` in the work's folder elsewhere. */
const links: Readonly<Record<string, string>> = { [`${work}/link`]: elsewhere }

const agentOf = (id: string, type: string, name: string): AgentInfo =>
  ({ id, type, name, description: name, status: 'running', kind: 'local_agent' }) as unknown as AgentInfo

const checker = agentOf('a1', 'general-purpose', 'CHECK')

/** What the spawn of an agent of the work `shop` notes of it. */
const indexOf = (agentId: string, type: string, name: string, work = 'shop') => ({
  agentId,
  workspace: '/shop',
  work,
  name,
  type,
  session: `${work}-1`,
  conversation: me,
  dispatchedAt: at,
})
const helper = agentOf('a2', 'Explore', 'CHECK')

interface Checked {
  readonly verdict: ToolCheckResult
  /** Each call that reached `goOn`. */
  readonly beneath: readonly ToolCheckInput[]
  /** How often `$.agent.list()` was asked. */
  readonly listed: number
  /** How many files in `started/` were read. */
  readonly startedRead: number
  /** How often the disk was asked for anything. */
  readonly looks: number
}

interface Setting {
  readonly beneath?: ToolCheckResult
  readonly agents?: readonly AgentInfo[]
  /** `null` for the coordinator's own call, which carries no `agentId`. */
  readonly agentId?: string | null
  readonly platform?: 'linux' | 'windows'
  /** The folder the call is made in, where it is not the session's. */
  readonly cwd?: string
  /** A folder whose look the person's rules refuse: Claude Code answers it as unknown, with no `realPath`. */
  readonly refused?: string
  /** A folder that this user may not look into, so that the look itself fails. */
  readonly barred?: string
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
  /** Values of the state beside it. */
  readonly state?: Readonly<Record<string, unknown>>
}

/** Checks one call of the agent `a1`, a one that checks the work unless `agents` says otherwise, over `beneath`. */
async function check(
  tool: string,
  input: Record<string, unknown>,
  {
    beneath = { decision: 'ask' },
    agents = [checker],
    agentId = 'a1',
    platform = 'linux',
    cwd = '/shop',
    refused,
    barred,
    linked = {},
    cacheAt,
    index = {},
    files: more = {},
    heldWork,
    state = {},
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
  const own = agents.filter(({ type }) => type === 'general-purpose')
  const noted: Record<string, object | null> = Object.fromEntries(
    own.map((agent) => [agent.id, indexOf(agent.id, agent.type, agent.name ?? '')]),
  )
  const started = Object.entries({ ...noted, ...index }).map(([id, value]): [string, string] => [
    `${data}/started/${id}.json`,
    value === null ? '{' : JSON.stringify(value),
  ])
  const given = Object.entries({ ...worked(me).files, ...placed, ...Object.fromEntries(started), ...more })
  const placeOf = (path: string): string =>
    isWindows ? onWindows(path) : cacheAt === undefined ? path : path.replace(`${cache}/`, `${cacheAt}/`)
  const files = Object.fromEntries(given.map(([path, text]) => [placeOf(path), text]))
  const env: Record<string, string> = isWindows ? { USERPROFILE: 'C:\\Users\\Ada' } : { HOME: '/home/ada' }
  const engine = makeCaller({ files, env, platform, cwd })
  if (heldWork !== undefined) engine.state.set('heldWork', heldWork)
  for (const [key, value] of Object.entries(state)) engine.state.set(key, value)
  let listed = 0
  let startedRead = 0
  let looks = 0
  const { stat, list, read } = engine.$.fs
  // A drive's letter answers to either case, as on Windows.
  const onDisk = (path: string): string => path.replace(/^[a-z]:/, (drive) => drive.toUpperCase())
  const $ = standIn(engine.$, {
    agent: {
      list: () => {
        listed += 1
        return Promise.resolve(agents)
      },
    },
    plugin: { root: isWindows ? onWindows(root) : root },
    fs: {
      read: (path: string) => {
        looks += 1
        if (path.includes('/started/')) startedRead += 1
        return read(onDisk(path))
      },
      list: (path: string) => {
        looks += 1
        return list(onDisk(path))
      },
      stat: async (path: string) => {
        looks += 1
        if (barred !== undefined && path.startsWith(barred)) throw new Error(`$.fs.stat(${path}) failed: EACCES`)
        if (refused !== undefined && (path === refused || path.startsWith(`${refused}/`))) {
          return { kind: 'other', size: 0, mtimeMs: 0, isLink: true }
        }
        const link = Object.keys(leads).find((one) => path === one || path.startsWith(`${one}/`))
        const real = onDisk(link === undefined ? path : path.replace(link, leads[link] ?? link))
        return { ...(await stat(real)), realPath: real }
      },
    },
  })
  const calls: ToolCheckInput[] = []
  // The coordinator's own call carries no `agentId`.
  const e = agentId === null ? { tool, input } : { tool, input, agentId }
  const verdict = await answerCheck($, e, {
    ...run,
    goOn: (call) => {
      calls.push(call)
      return Promise.resolve(beneath)
    },
  })
  return { verdict, beneath: calls, listed, startedRead, looks }
}

const allowed: ToolCheckResult = { decision: 'allow' }
const asked: ToolCheckResult = { decision: 'ask' }
const brief = { file_path: `${work}/briefs/CHECK.md` }

// The one rule

test("orchestra's allow stands only over an ask that names nobody's own question, and any other verdict as it came", async () => {
  expect((await check('Read', brief)).verdict).toEqual(allowed)
  for (const beneath of [
    { decision: 'ask', rule: 'Read(//home/ada/.local/share/**)' },
    { decision: 'ask', hook: 'PreToolUse' },
    { decision: 'ask', setting: 'permissions.blockReadsOutsideWorkingDirectories' },
    { decision: 'ask', plugin: 'guard@market' },
    { decision: 'deny', reason: 'a deny rule', rule: 'Read(//home/ada/**)' },
    { decision: 'allow', rule: 'Read' },
  ] as const) {
    const checked = await check('Read', brief, { beneath })
    expect(checked.verdict).toEqual(beneath)
    expect(checked.beneath).toEqual([{ tool: 'Read', input: brief, agentId: 'a1' }])
  }
})

// The reads

test('whoever checks reads, searches and lists the two places by their absolute paths', async () => {
  const places = [work, session]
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
    ['Read', { file_path: 'briefs/CHECK.md' }],
  ] as const) {
    expect([tool, input, (await check(tool, input)).verdict]).toEqual([tool, input, asked])
  }
})

test('on Windows a path with its drive and backslashes is read where it lands, and any other form is asked about', async () => {
  const windows = { platform: 'windows' } as const
  const folder = onWindows(work).replaceAll('/', '\\')
  for (const [tool, input] of [
    ['Read', { file_path: `${folder}\\briefs\\CHECK.md` }],
    ['Read', { file_path: `c${folder.slice(1)}\\briefs\\CHECK.md` }],
    ['Grep', { pattern: 'tool.check', path: folder }],
    ['Glob', { pattern: '**\\*.md', path: folder }],
  ] as const) {
    expect([tool, input, (await check(tool, input, windows)).verdict]).toEqual([tool, input, allowed])
  }
  for (const [tool, input] of [
    // Git Bash's spelling of the same file, which Claude Code's tools need not read so.
    ['Read', { file_path: `/c${onWindows(work).slice(2)}/briefs/CHECK.md` }],
    ['Read', { file_path: 'briefs\\CHECK.md' }],
    ['Glob', { pattern: 'C:\\elsewhere\\*', path: folder }],
    ['Glob', { pattern: 'c:/elsewhere/*', path: folder }],
    ['Glob', { pattern: '..\\..\\**', path: folder }],
  ] as const) {
    expect([tool, input, (await check(tool, input, windows)).verdict]).toEqual([tool, input, asked])
  }
})

test('a place whose look is refused admits nothing and takes nothing from the others', async () => {
  const refused = { refused: `${root}/jobs` }
  expect((await check('Read', brief, refused)).verdict).toEqual(allowed)
  // A refused place admits nothing in its stead.
  expect((await check('Read', { file_path: `${elsewhere}/secret.txt` }, refused)).verdict).toEqual(asked)
})

test('a path that this user may not look at is left to Claude Code, and the rule does not break on it', async () => {
  for (const [tool, input] of [
    ['Glob', { pattern: '*', path: `${elsewhere}/uv` }],
    ['Read', { file_path: `${work}/link/secret.txt` }],
  ] as const) {
    const { verdict } = await check(tool, input, { barred: tool === 'Glob' ? elsewhere : `${work}/link` })
    expect([tool, verdict]).toEqual([tool, asked])
  }
})

test("a shell command, another agent's call and a chat's of any other file are left as Claude Code answers", async () => {
  const shell = await check('Bash', { command: `cat ${work}/briefs/CHECK.md` })
  const helped = await check('Read', brief, { agents: [helper], agentId: 'a2' })
  const chat = await check('Read', { file_path: `${elsewhere}/secret.txt` }, inChat)
  expect([shell.verdict, helped.verdict, chat.verdict]).toEqual([asked, asked, asked])
  // `tool.check` runs for every call of the conversation, so one of another agent costs a look at the list and no file.
  expect([shell.listed, helped.listed, chat.listed]).toEqual([1, 1, 0])
  expect([shell.startedRead, helped.startedRead, chat.startedRead]).toEqual([1, 0, 0])
})

test('an agent brings its own copy to a commit it was given by that one command alone, and any other is asked about', async () => {
  const [ordered, sent, own, late, behind] = ['a', 'b', 'c', 'd', 'e'].map((sign) => sign.repeat(40)) as [string, string, string, string, string]
  const copy = '/shop/.claude/worktrees/agent-a1'
  const message = (text: string, isFromAgent: boolean) => `${messageTexts.heading(at, 2, 'CHECK', isFromAgent)}\n\n\`\`\`\n${text}\n\`\`\`\n`
  const files = {
    ...agentFiles('a1', 'CHECK', { reads: ordered }),
    [`${work}/briefs/CHECK.md`]: `The work to check stands at the commit ${ordered}, as your copy does.\n\nLook at the commit ${behind} too.\n`,
    [`${work}/messages/CHECK.md`]: [message(`It stands at the commit ${sent}.`, false), message(`I saw ${own}.`, true), message(`Or at ${late.slice(0, 12)}.`, false)].join('\n'),
    [`${copy}/.git`]: '',
    [`${copy}/src/a.ts`]: '',
    '/shop/.claude/worktrees/agent-a2/.git': '',
  }
  const step = `git checkout --detach ${sent}`
  const inCopy: Setting = { files, cwd: copy }
  const cases: readonly (readonly [string, string, Setting, ToolCheckResult])[] = [
    ['the commit of a message', step, inCopy, allowed],
    ['the commit of its order', `git checkout --detach ${ordered}`, inCopy, allowed],
    ['from a folder of its copy', step, { ...inCopy, cwd: `${copy}/src` }, allowed],
    ['a commit that it named itself', `git checkout --detach ${own}`, inCopy, asked],
    ['one that Claude named behind the prompt', `git checkout --detach ${behind}`, inCopy, allowed],
    ['a commit named by its short hash', `git checkout --detach ${late.slice(0, 12)}`, inCopy, allowed],
    ['more of it than was named', `git checkout --detach ${late}`, inCopy, asked],
    ['a commit cut short', `git checkout --detach ${sent.slice(0, 12)}`, inCopy, asked],
    ['a branch', 'git checkout --detach main', inCopy, asked],
    ['without --detach', `git checkout ${sent}`, inCopy, asked],
    ['by force', `git checkout --force --detach ${sent}`, inCopy, asked],
    ['a second command behind it', `${step} && rm -r src`, inCopy, asked],
    ['a second line behind it', `${step}\nrm -r src`, inCopy, asked],
    ['a file behind it', `${step} -- a.ts`, inCopy, asked],
    ['another folder in front of it', `git -C /shop checkout --detach ${sent}`, inCopy, asked],
    ["in the session's folder", step, { files }, asked],
    ["in another agent's copy", step, { ...inCopy, cwd: '/shop/.claude/worktrees/agent-a2' }, asked],
    ['a question of a rule', step, { ...inCopy, beneath: { decision: 'ask', rule: 'Bash(git checkout:*)' } }, { decision: 'ask', rule: 'Bash(git checkout:*)' }],
    ['a refusal', step, { ...inCopy, beneath: { decision: 'deny' } }, { decision: 'deny' }],
  ]
  for (const [what, command, setting, verdict] of cases) expect([what, (await check('Bash', { command }, setting)).verdict]).toEqual([what, verdict])
  expect((await check('Bash', { command: step, dangerouslyDisableSandbox: true }, inCopy)).verdict).toEqual(asked)
})

// The reads of the main conversation

/** A call of the main conversation in a chat that typed no start and holds no work. */
const inChat: Setting = { agentId: null }
const guidePage = { file_path: `${root}/guide/asking.md` }

/** The files of a work beside `shop`, as its record names its folder and its end. */
const workOf = (name: string, workspace: string, end: Work['end'] = null): Readonly<Record<string, string>> => ({
  [`${data}/${name}/work.json`]: JSON.stringify(workRecord({ name, workspace, end })),
})
const ended = { at, how: 'done' } as const
const kiosk = workOf('kiosk', '/shop', ended)
const others = workOf('other', '/bakery')

test("in every conversation the plugin, the person's settings and each work of this project are read unasked", async () => {
  const files = [
    guidePage.file_path,
    `${root}/docs/configuration.md`,
    `${root}/schema/config.schema.json`,
    `${root}/mod/index.ts`,
    `${data}/my-settings.json`,
    brief.file_path,
    `${data}/kiosk/reports/CHECK-3.1.md`,
    `${cache}/kiosk/kiosk-1/scratch/S1-LOOK/home.png`,
    `${cache}/shop/shop-1/captures/home.png`,
    `${cache}/shop/shop-1/pages/k3f2.html`,
  ]
  for (const file of files) {
    expect([file, (await check('Read', { file_path: file }, { ...inChat, files: kiosk })).verdict]).toEqual([file, allowed])
  }
  for (const path of [root, work, `${data}/kiosk`, `${cache}/kiosk`]) {
    const setting = { ...inChat, files: kiosk }
    expect([path, (await check('Grep', { pattern: 'till', path }, setting)).verdict]).toEqual([path, allowed])
    expect([path, (await check('Glob', { pattern: '**/*.md', path }, setting)).verdict]).toEqual([path, allowed])
  }
  // The work another conversation holds is this project's all the same.
  expect((await check('Read', brief, { ...inChat, files: worked('other').files })).verdict).toEqual(allowed)
})

test('any other read and any other tool of the main conversation is asked about', async () => {
  const setting = {
    ...inChat,
    files: { ...kiosk, ...others },
    // Of a page of the plugin, and in a work's folder, to a work of another project.
    linked: { [`${root}/out`]: elsewhere, [`${work}/next`]: `${data}/other` },
  }
  for (const [tool, input] of [
    ['Read', { file_path: `${elsewhere}/secret.txt` }],
    ['Read', { file_path: `${data}/other/request.md` }],
    ['Read', { file_path: `${cache}/other/other-1/captures/home.png` }],
    ['Read', { file_path: `${work}/../other/request.md` }],
    ['Read', { file_path: `${work}/next/request.md` }],
    ['Read', { file_path: `${work}/link/secret.txt` }],
    ['Read', { file_path: `${root}/out/secret.txt` }],
    ['Read', { file_path: `${root}/../guard/index.ts` }],
    ['Read', { file_path: `${root}-2/index.ts` }],
    ['Read', { file_path: `${data}/policies/4f2a.json` }],
    ['Read', { file_path: `${data}/my-settings.json.bak` }],
    ['Read', { file_path: 'guide/asking.md' }],
    ['Grep', { pattern: 'key', path: data }],
    ['Glob', { pattern: '**/*.md', path: data }],
    ['Grep', { pattern: 'key', path: cache }],
    ['Glob', { pattern: '**/*.md', path: cache }],
    ['Grep', { pattern: 'key', path: `${data}/policies` }],
    ['Grep', { pattern: 'key', path: `${work}/link` }],
    ['Grep', { pattern: 'key' }],
    ['Glob', { pattern: '../**', path: work }],
    ['Write', brief],
    ['Edit', { file_path: `${data}/my-settings.json` }],
  ] as const) {
    expect([tool, input, (await check(tool, input, setting)).verdict]).toEqual([tool, input, asked])
  }
})

test('a work whose record cannot be read, or is a copy of another, is asked about and is no fault', async () => {
  const path = `${data}/kiosk/work.json`
  const cases: readonly Readonly<Record<string, string>>[] = [
    { [path]: '{' },
    {},
    { [path]: workOf('shop', '/shop')[`${data}/shop/work.json`] ?? '' },
  ]
  for (const files of cases) {
    // A fault would be thrown here.
    const read = await check('Read', { file_path: `${data}/kiosk/request.md` }, { ...inChat, files })
    expect([files, read.verdict]).toEqual([files, asked])
  }
})

test("a rule of the person's keeps its say on such a read, and one that Claude Code does not ask about costs no look", async () => {
  for (const beneath of [
    { decision: 'ask', rule: 'Read(//plugins/orchestra/**)' },
    { decision: 'deny', reason: 'a deny rule', rule: 'Read(//plugins/orchestra/**)' },
    { decision: 'allow' },
  ] as const) {
    const { verdict, looks } = await check('Read', guidePage, { ...inChat, beneath })
    expect([verdict, looks]).toEqual([beneath, 0])
  }
})

// Which agent of orchestra's, and of which work

test('an agent the list does not name reads and writes its own places by what its spawn noted, and one of another type none', async () => {
  const unlisted = { agents: [], index: { a1: indexOf('a1', 'general-purpose', 'CHECK') } }
  expect((await check('Read', brief, unlisted)).verdict).toEqual(allowed)
  expect((await check('Write', { file_path: `${scratch}/notes.md` }, unlisted)).verdict).toEqual(allowed)
  // The list's type decides where it names the id.
  const other = { agents: [agentOf('a1', 'Explore', 'CHECK')], index: unlisted.index }
  expect((await check('Read', brief, other)).verdict).toEqual(asked)
  // What Claude Code lists of one that checks names no work, so what its spawn noted decides.
  const listed = { agents: [agentOf('a1', 'general-purpose', 'CHECK')] }
  expect((await check('Read', brief, listed)).verdict).toEqual(allowed)
  expect((await check('Read', brief, { agents: [agentOf('a1', 'claude', 'CHECK')] })).verdict).toEqual(asked)
})

test('where what the spawn noted cannot be read, the rule fails, so that Claude Code asks and one fault is recorded', { timeoutMs: loadLimit }, async ($, on) => {
  const engine = makeCaller({ files: { ...worked(me).files, ...placed, [`${data}/started/a1.json`]: '{' } })
  answerFrom(engine, on)
  on('tool.check', () => ({ decision: 'ask' as const }))
  const checked = await $.tool.check({ tool: 'Read', input: brief, agentId: 'a1' })
  expect(checked.decision).toBe('ask')
  expect(faultsIn(engine)).toHaveLength(1)
})

test('an agent of a work another conversation took reads and writes none of its places', async () => {
  const taken = { files: worked('other').files, heldWork: 'shop' }
  expect((await check('Read', brief, taken)).verdict).toEqual(asked)
  expect((await check('Write', { file_path: `${scratch}/notes.md` }, taken)).verdict).toEqual(asked)
})

test('after a clear, an agent reads its places while the folder names the conversation that sent it out, and not after', async () => {
  const sentBefore = { ...indexOf('a1', 'general-purpose', 'CHECK'), conversation: 'before-the-clear' }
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
    expect((await check(tool, { file_path: `${session}/scratch/CHECK-2/notes.md` })).verdict).toEqual(asked)
    expect((await check(tool, { file_path: `${work}/briefs/CHECK.md` })).verdict).toEqual(asked)
  }
  // An open question on a notebook stays Claude Code's.
  expect((await check('NotebookEdit', { notebook_path: `${scratch}/till.ipynb` })).verdict).toEqual(asked)
})

test("a folder whose name goes on where the agent's own ends, as the next agent's of its job does, stays closed", async () => {
  expect((await check('Write', { file_path: `${scratch}-2/notes.md` })).verdict).toEqual(asked)
  expect((await check('Read', { file_path: `${work}-2/briefs/CHECK.md` })).verdict).toEqual(asked)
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
    const agents = [agentOf('a1', 'general-purpose', name)]
    for (const file of [`${session}/captures/home.png`, `${session}/scratch/CHECK-2/notes.md`]) {
      expect([name, file, (await check('Write', { file_path: file }, { agents })).verdict]).toEqual([name, file, asked])
    }
  }
})
