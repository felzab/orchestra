// The dispatch of an agent: the `Agent` call as orchestra's handler answers it. Each case that lets a call through counts
// the calls of `goOn`, and each refusal says that there was none.
import type {
  AgentInfo,
  AgentReportInput,
  AgentSpawnInput,
  AgentSpawnResult,
  EngineInterface,
  On,
  ToolCallInput,
  ToolCallResult,
  TurnStepInput,
} from 'claude-code'
import { expect, mock, test } from 'claude-code/testing'
import { jobs, typeOf, type Job } from '../mod/core/jobs.ts'
import { renderOrder, type Order } from '../mod/core/order.ts'
import { briefFile } from '../mod/core/paths.ts'
import type { Helper, PlannedItem, Session } from '../mod/core/records.ts'
import type { StepFailed } from '../mod/core/fault.ts'
import { timeAt } from '../mod/core/time.ts'
import type { DispatchHold } from '../mod/core/types.ts'
import { answerAgentCall, answerSpawn, noteStep, onDefinition } from '../mod/events/dispatch.ts'
import { answerReport } from '../mod/events/end.ts'
import { dispatchSteps, holdTexts } from '../mod/text/dispatch.ts'
import { takeoverStrings } from '../mod/text/takeover.ts'
import { findStarted, runs } from '../mod/io/agents.ts'
import { answerFrom, data, faultsIn, held, logged, makeCaller, me, recorded, worked } from './caller.ts'

const root = '/plugin'
const shop = `${data}/shop`
const cache = '/home/ada/.cache/orchestra'
const goalAdditions = '/shop/.claude/orchestra/goals.md'
const personal = `${data}/my-settings.json`
const at = '2026-01-02T03:04:05+00:00'
/** The time the made-up engine's clock gives, as orchestra writes it. */
const now = timeAt(Date.UTC(2026, 0, 2, 3, 4, 5))

const guide = Object.fromEntries(
  ['goals', 'method', 'traps', 'code', 'writing'].map((page) => [
    `${root}/guide/${page}.md`,
    `# ${page}\n\nThe ${page}.`,
  ]),
)
const jobPages = Object.fromEntries(jobs.map((job) => [`${root}/jobs/${job}.md`, `# The job ${job}\n`]))

const item: PlannedItem = { id: 'S1', title: 'The till', paths: ['src/till.ts'], requirements: [], premises: [] }

/** An order as `brief` renders it, of the item S1 unless other paths are given. */
function orderOf(job: Job, given: { paths?: readonly string[]; isPlanSession?: boolean } = {}): Order {
  return {
    name: `S1-${job.toUpperCase()}`,
    job,
    round: 1,
    item: { ...item, paths: given.paths ?? item.paths },
    session: recorded.sessions[0] as Session,
    base: null,
    root,
    isPlanSession: given.isPlanSession ?? false,
    hasJobPage: true,
    places: [],
    requirements: [],
    workFolder: shop,
    treeSetup: { value: null, source: 'default' },
    earlier: null,
    checklists: [],
    notes: null,
  }
}

/** What Claude Code's look at a checkout gives. */
const checkout = {
  vcs: 'git',
  root: '/shop',
  mainRoot: '/shop',
  revision: '0a1b2c3',
  branch: 'shop-1',
  defaultBranch: 'main',
  remote: null,
}

interface Given {
  /** What the session's record holds besides. `null`: the folder holds no work at all. */
  readonly session?: Partial<Session> | null
  readonly orders?: readonly Order[]
  readonly hasGit?: boolean
  readonly files?: Readonly<Record<string, string>>
}

/**
 * A folder in which this conversation works on `shop`, with the plugin's pages and the orders given. Its state keeps a
 * value for each member of a family, by its `id`, as Claude Code does, and its list of agents is `listed`.
 */
async function folderOf({ session = {}, orders = [], hasGit = true, files = {} }: Given = {}) {
  const work = session === null ? {} : worked(me, session).files
  const engine = makeCaller({ files: { ...work, ...guide, ...jobPages, [goalAdditions]: '# Our goals\n', ...files } })
  for (const order of orders) engine.files.set(briefFile(shop, order.name), await renderOrder(order, []))
  const values = new Map<string, unknown>()
  const place = ({ key, id }: { key: string; id?: string }): string => `${key}#${id ?? ''}`
  const state = {
    get: (ref: { key: string; id?: string }) => Promise.resolve({ value: values.get(place(ref)), version: 0 }),
    set: (ref: { key: string; id?: string }, value: unknown) => {
      values.set(place(ref), value)
      return Promise.resolve({ isSet: true, version: 1 })
    },
  }
  const listed: AgentInfo[] = []
  const $ = {
    ...engine.$,
    state,
    plugin: { root },
    agent: { list: () => Promise.resolve([...listed]) },
    vcs: { detect: () => Promise.resolve(hasGit ? checkout : null) },
  } as unknown as EngineInterface
  /** What `override` leaves, and what `unchecked` leaves. */
  const passOnce = () => values.set('passOnce#', 'the person agreed')
  const switchOff = () => {
    values.set('heldWork#', 'shop')
    values.set('uncheckedSession#', 'shop-1')
  }
  return { ...engine, $, values, listed, passOnce, switchOff }
}

/** The call `brief` gives for an order. */
const callFor = ({ name, job }: Order) => ({
  subagent_type: `orchestra:${typeOf(job)}`,
  name,
  description: `${job} of S1`,
  prompt: `Your order is the file \`${briefFile(shop, name)}\`.`,
  isolation: 'worktree' as const,
})

/** What stands around the handler: the entries that may hold a dispatch back, and Claude Code beneath. */
interface Beneath {
  readonly holds?: readonly DispatchHold[]
  /** `interrupt` aborts the handler's signal, as the person's interrupt of the call does. */
  readonly beneath?: (call: ToolCallInput, interrupt: () => void) => Promise<ToolCallResult>
}

/**
 * Makes the call through the handler, as the coordinator does unless an agent's id is given. What Claude Code answers
 * beneath is `beneath`'s, which is handed the call. Where the handler throws, so does this.
 */
async function dispatch(
  $: EngineInterface,
  fields: Record<string, unknown>,
  { holds = [], beneath = () => Promise.resolve({ result: 'started' }) }: Beneath = {},
) {
  const e = { tool: 'Agent', tool_use_id: 'u1', ...fields } as unknown as ToolCallInput
  const calls: ToolCallInput[] = []
  const call = new AbortController()
  const goOn = (made: ToolCallInput): Promise<ToolCallResult> => {
    calls.push(made)
    return beneath(made, () => {
      call.abort()
    })
  }
  const run = { signal: call.signal, budget: { remainingMs: 40_000 }, know: () => undefined, goOn }
  const result = await answerAgentCall($, e, run, holds)
  const made: Record<string, unknown>[] = calls.map((call) => ({ ...call }))
  return { e, result, calls, made, deny: result.deny ?? '' }
}

/** Each document of a prompt: its source and its text. */
const documentsOf = (prompt: unknown) =>
  [
    ...String(prompt).matchAll(
      /<document index="\d+">\n<source>(.*)<\/source>\n<document_content>\n([\s\S]*?)<\/document_content>\n<\/document>\n/g,
    ),
  ].map(([, source, text]) => ({ source, text }))

/** The paths an order lists under "The pages you work by". */
const listedIn = (order: string): string[] =>
  /## The pages you work by\n\n((?:- `.*`\n?)+)/
    .exec(order)?.[1]
    ?.trim()
    .split('\n')
    .map((line) => line.slice(3, -1)) ?? []

const build = orderOf('build')

// The order found, and the three refusals

test("an order found by the call's name puts its prompt, model, effort and isolation in place, and goes on once", async () => {
  const { $ } = await folderOf({ orders: [build] })
  // What brief never gives is not kept, a folder of the coordinator's choosing among it; but whether it waits.
  const given = { model: 'haiku', effort: 'low', isolation: 'remote', cwd: '/elsewhere', mode: 'plan' }
  const { result, made } = await dispatch($, { ...callFor(build), ...given, run_in_background: true })
  expect(result).toEqual({ result: 'started' })
  expect(made).toHaveLength(1)
  const [call = {}] = made
  expect(call).toEqual({
    tool: 'Agent',
    tool_use_id: 'u1',
    subagent_type: 'orchestra:writer',
    name: 'S1-BUILD',
    description: 'build of S1',
    run_in_background: true,
    prompt: expect.stringMatching(/^<documents>\n/),
    model: 'opus',
    effort: 'high',
    isolation: 'worktree',
  })
})

test('a call without an order, or of another type than its order, is refused naming brief, and starts nothing', async () => {
  const folder = await folderOf({ orders: [build] })
  const missing = await dispatch(folder.$, { ...callFor(build), name: 'S9-BUILD' })
  expect(missing.made).toHaveLength(0)
  expect(missing.deny).toContain(`No order for the agent "S9-BUILD" can be read at ${briefFile(shop, 'S9-BUILD')}`)
  expect(missing.deny).toContain('call brief')
  const nameless = await dispatch(folder.$, { subagent_type: 'orchestra:writer', prompt: 'Build the till.' })
  expect([nameless.made, nameless.deny]).toEqual([[], expect.stringContaining('call brief')])
  const other = await dispatch(folder.$, { ...callFor(build), subagent_type: 'orchestra:reviewer' })
  expect(other.made).toHaveLength(0)
  expect(other.deny).toContain('is for the type orchestra:writer, and the call names orchestra:reviewer')
  expect(other.deny).toContain('brief gave')
  // Each may be passed, and says so.
  for (const { deny } of [missing, nameless, other]) expect(deny).toContain('call "override"')
  expect(logged(folder)).toEqual(['refused', 'refused', 'refused'])
})

/** The record of S1-BUILD, and one of an agent that has ended. */
const recordOf = `${shop}/agents/S1-BUILD.json`
const ended = JSON.stringify({ name: 'S1-BUILD', session: 'shop-1', state: 'ended', report: null })

test('a name whose record stands is refused naming SendMessage and brief with after, also where it cannot be read', async () => {
  for (const text of [ended, '{']) {
    const folder = await folderOf({ orders: [build], files: { [recordOf]: text } })
    const { made, deny } = await dispatch(folder.$, callFor(build))
    expect([text, made]).toEqual([text, []])
    expect(deny).toContain('"S1-BUILD" has started already: send it more work with SendMessage')
    expect(deny).toContain('call brief with after="S1-BUILD"')
    expect(deny).not.toContain('override')
  }
})

test("an agent of another type, or of another work, that bears the dispatch's name does not hold it back", async () => {
  const folder = await folderOf({ orders: [build] })
  folder.listed.push(
    { id: 'a1', name: 'S1-BUILD', status: 'running', type: 'general-purpose' } as AgentInfo,
    { id: 'a2', name: 'S1-BUILD', status: 'completed', type: 'orchestra:writer' } as AgentInfo,
  )
  expect((await dispatch(folder.$, callFor(build))).made).toHaveLength(1)
})

test('of two calls of one name made at once, one alone goes on', async () => {
  const folder = await folderOf({ orders: [build] })
  // Claude Code's look at the folder answers each call once both have asked, so both have looked for a record by then.
  let release = (): void => undefined
  const asked = new Promise<void>((resolve) => {
    let calls = 0
    release = () => {
      calls += 1
      if (calls === 2) resolve()
    }
  })
  const detect = async () => {
    release()
    await asked
    return checkout
  }
  const $ = { ...folder.$, vcs: { detect } } as unknown as EngineInterface
  const both = await Promise.all([dispatch($, callFor(build)), dispatch($, callFor(build))])
  expect(both.map(({ made }) => made.length).sort()).toEqual([0, 1])
  expect(both.map(({ deny }) => deny).join()).toContain('has started already')
})

test("a started name in another case, or one that holds a path, opens no running agent's order", async () => {
  const folder = await folderOf({ orders: [build] })
  folder.files.set(recordOf, ended)
  /** As Windows and macOS read a path: in any case, and with `..` resolved. */
  const resolved = (path: string): string => {
    const parts: string[] = []
    for (const part of path.split('/')) {
      if (part === '..') parts.pop()
      else parts.push(part)
    }
    const whole = parts.join('/')
    return [...folder.files.keys()].find((file) => file.toLowerCase() === whole.toLowerCase()) ?? whole
  }
  const read = (path: string) => folder.$.fs.read(resolved(path))
  const $ = { ...folder.$, fs: { ...folder.$.fs, read } } as unknown as EngineInterface
  for (const name of ['s1-build', '../briefs/S1-BUILD', 'S1-BUILD/../S1-BUILD']) {
    const { made, deny } = await dispatch($, { ...callFor(build), name })
    expect([name, made]).toEqual([name, []])
    expect(deny).toContain('call brief')
  }
  expect((await dispatch($, callFor(build))).deny).toContain('has started already')
})

// Other agents, and conversations without a session

test('outside a live session a call of any type goes on as made, and in one another type does too', async () => {
  const general = { subagent_type: 'general-purpose', prompt: 'Look around.', model: 'haiku', isolation: 'worktree' }
  for (const session of [null, { end: at }]) {
    const { $ } = await folderOf({ session, orders: [build] })
    for (const fields of [general, callFor(build)]) {
      const { e, calls, result } = await dispatch($, fields)
      expect([calls.length, result]).toEqual([1, { result: 'started' }])
      expect(calls[0]).toBe(e)
    }
  }
  const { $ } = await folderOf({ orders: [build] })
  const { e, calls } = await dispatch($, general)
  expect(calls).toHaveLength(1)
  expect(calls[0]).toBe(e)
})

// The prompt, the model and the isolation

test('for each job the prompt holds the pages its order lists, the goal additions, the job page and the order', async () => {
  for (const job of jobs) {
    const order = orderOf(job)
    const folder = await folderOf({ orders: [order] })
    const { made } = await dispatch(folder.$, callFor(order))
    expect([job, made.length]).toEqual([job, 1])
    const [call = {}] = made
    expect([job, call.model, call.effort]).toEqual([job, 'opus', 'high'])
    const path = briefFile(shop, order.name)
    const text = folder.files.get(path) ?? ''
    const jobPage = `${root}/jobs/${job}.md`
    const pages = listedIn(text).filter((page) => page !== jobPage)
    expect([job, listedIn(text).at(-1)]).toEqual([job, jobPage])
    expect(documentsOf(call.prompt)).toEqual([
      ...pages.map((page) => ({ source: page, text: `${guide[page] ?? ''}\n` })),
      { source: `${goalAdditions}, this project's own goals`, text: '# Our goals\n' },
      { source: jobPage, text: jobPages[jobPage] },
      { source: path, text },
    ])
    expect(String(call.prompt).split('\n').at(-1)).toBe(`Your order is the file \`${path}\`.`)
  }
})

test("a plan session's build gets the goals, an order's own paths choose its pages, and a page not there is left out", async () => {
  const plan = orderOf('build', { isPlanSession: true })
  const planned = await folderOf({ session: { name: 'shop-plan' }, orders: [plan] })
  const sources = async (folder: Awaited<ReturnType<typeof folderOf>>, order: Order) =>
    documentsOf((await dispatch(folder.$, callFor(order))).made[0]?.prompt).map(({ source }) => source)
  expect((await sources(planned, plan))[0]).toBe(`${root}/guide/goals.md`)
  // An order whose paths name words as well as code, as where brief was given paths beside the item's.
  const both = orderOf('build', { paths: ['src/till.ts', 'docs/till.md'] })
  const words = await folderOf({ orders: [both] })
  expect(await sources(words, both)).toContain(`${root}/guide/writing.md`)
  const bare = await folderOf({ orders: [build] })
  bare.files.delete(goalAdditions)
  bare.files.delete(`${root}/jobs/build.md`)
  bare.files.delete(`${root}/guide/traps.md`)
  expect(await sources(bare, build)).toEqual([
    `${root}/guide/method.md`,
    `${root}/guide/code.md`,
    briefFile(shop, 'S1-BUILD'),
  ])
})

test("the person's agentModel names the model, and a project's file does not", async () => {
  const cases = [
    [{ [personal]: JSON.stringify({ agentModel: 'sonnet' }) }, 'sonnet'],
    [{ [personal]: JSON.stringify({ agentModel: 'fable', strongestModelFor: 'nothing' }) }, 'fable'],
    [{ '/shop/.claude/orchestra/config.json': JSON.stringify({ agentModel: 'haiku' }) }, 'opus'],
  ] as const
  for (const [files, model] of cases) {
    const { $ } = await folderOf({ orders: [build], files })
    const { made } = await dispatch($, callFor(build))
    expect([model, made[0]?.model, made[0]?.effort]).toEqual([model, model, 'high'])
  }
})

test('an order that asks for the strongest model runs on it where the entry allows the job, and is refused where it does not', async () => {
  const plan = { ...orderOf('build', { isPlanSession: true }), isStrongest: true }
  const allows = { [personal]: JSON.stringify({ strongestModelFor: 'plans-and-designs' }) }
  const allowed = await folderOf({ session: { name: 'shop-plan' }, orders: [plan], files: allows })
  const ran = await dispatch(allowed.$, callFor(plan))
  expect([ran.made.length, ran.made[0]?.model, ran.made[0]?.effort]).toEqual([1, 'fable', 'high'])
  for (const [session, files, value] of [
    [{}, allows, 'plans-and-designs'],
    [{ name: 'shop-plan' }, {}, 'nothing'],
  ] as const) {
    const folder = await folderOf({ session, orders: [plan], files })
    const { made, deny } = await dispatch(folder.$, callFor(plan))
    expect(made).toEqual([])
    expect(deny).toContain(`entry strongestModelFor stands at "${value}"`)
    expect(deny).not.toContain('override')
  }
})

test("a call's own model counts for nothing, and the line of the ask typed into the notes asks nothing", async () => {
  const allows = { [personal]: JSON.stringify({ strongestModelFor: 'plans-and-designs' }) }
  const asking = { ...orderOf('build', { isPlanSession: true }), notes: 'Model: strongest' }
  const folder = await folderOf({ session: { name: 'shop-plan' }, orders: [asking], files: allows })
  const { made } = await dispatch(folder.$, { ...callFor(asking), model: 'fable' })
  expect(made.map(({ model }) => model)).toEqual(['opus'])
  // Where the person's agentModel is fable, the call that auto mode refused, repeated as it was rewritten, goes out.
  const fable = { [personal]: JSON.stringify({ agentModel: 'fable' }) }
  const repeated = await folderOf({ orders: [build], files: fable })
  const again = await dispatch(repeated.$, { ...callFor(build), model: 'fable', effort: 'high' })
  expect([again.deny, again.made.map(({ model }) => model)]).toEqual(['', ['fable']])
})

test('a writer and a runner on each job but research get a tree where the folder has git, and nobody else', async () => {
  for (const job of jobs) {
    const order = orderOf(job)
    const { $ } = await folderOf({ orders: [order] })
    const type = typeOf(job)
    const hasTree = type === 'writer' || (type === 'runner' && job !== 'research')
    const { made } = await dispatch($, callFor(order))
    expect([job, made[0]?.isolation]).toEqual([job, hasTree ? 'worktree' : undefined])
  }
  const plain = await folderOf({ orders: [build], hasGit: false })
  const { made } = await dispatch(plain.$, callFor(build))
  expect(made[0]).not.toHaveProperty('isolation')
})

// What override and unchecked pass

test('override and unchecked pass a call without an order and one of another type, which go on as made', async () => {
  const cases = [
    { ...callFor(build), name: 'S9-BUILD' },
    { ...callFor(build), subagent_type: 'orchestra:runner' },
  ]
  for (const fields of cases) {
    for (const pass of ['override', 'unchecked'] as const) {
      const folder = await folderOf({ orders: [build] })
      if (pass === 'override') folder.passOnce()
      else folder.switchOff()
      const { made, result } = await dispatch(folder.$, { ...fields, model: 'fable', effort: 'low' })
      // On its definition's model and effort, with nothing noted of it.
      expect([pass, made]).toEqual([pass, [{ tool: 'Agent', tool_use_id: 'u1', ...fields }]])
      expect(result).toEqual({ result: 'started' })
      expect(logged(folder)).toEqual([pass === 'override' ? 'overridden' : 'unchecked'])
      expect(folder.files.has(recordOf)).toBe(false)
      if (pass === 'override') expect(folder.values.get('passOnce#')).toBeNull()
    }
  }
})

test("where the conversation goes to another, unchecked work after the dispatch's look, that work's switch passes nothing", async () => {
  const folder = await folderOf({ orders: [build] })
  const otherSession = { ...(recorded.sessions[0] as Session), name: 'other-1', branch: null }
  const other = { ...recorded, name: 'other', sessions: [otherSession] }
  folder.files.set(`${data}/other/work.json`, JSON.stringify(other))
  folder.values.set('uncheckedSession#', 'other-1')
  // Right after the read of the order, as where an `open` of the same conversation ran beside the call.
  const read = (path: string): Promise<string> => {
    const text = folder.$.fs.read(path)
    if (path === briefFile(shop, 'S9-BUILD')) {
      folder.files.set(held, JSON.stringify({ conversation: me, work: 'other' }))
      folder.values.set('heldWork#', 'other')
    }
    return text
  }
  const $ = { ...folder.$, fs: { ...folder.$.fs, read } } as unknown as EngineInterface
  const { made, deny } = await dispatch($, { ...callFor(build), name: 'S9-BUILD' })
  expect(made).toEqual([])
  expect(deny).toContain('No order for the agent "S9-BUILD"')
})

test('neither override nor unchecked passes a name that has started or the strongest model the entry refuses', async () => {
  const refusals = {
    started: (folder: Awaited<ReturnType<typeof folderOf>>) => {
      folder.files.set(recordOf, ended)
      return Promise.resolve(callFor(build))
    },
    // A refusal that may be passed comes after the started name, so a pass of it cannot start a second agent of the name.
    startedOfOtherType: (folder: Awaited<ReturnType<typeof folderOf>>) => {
      folder.files.set(recordOf, ended)
      return Promise.resolve({ ...callFor(build), subagent_type: 'orchestra:runner' })
    },
    // A record that cannot be read may be a running agent's.
    unreadableOfOtherType: (folder: Awaited<ReturnType<typeof folderOf>>) => {
      folder.files.set(recordOf, '{')
      return Promise.resolve({ ...callFor(build), subagent_type: 'orchestra:runner' })
    },
    strongest: async (folder: Awaited<ReturnType<typeof folderOf>>) => {
      folder.files.set(briefFile(shop, 'S1-BUILD'), await renderOrder({ ...build, isStrongest: true }, []))
      return callFor(build)
    },
  }
  for (const [what, prepare] of Object.entries(refusals)) {
    for (const pass of ['override', 'unchecked'] as const) {
      const folder = await folderOf({ orders: [build] })
      const fields = await prepare(folder)
      if (pass === 'override') folder.passOnce()
      else folder.switchOff()
      const { made, deny } = await dispatch(folder.$, fields)
      expect([what, pass, made]).toEqual([what, pass, []])
      expect(deny).not.toContain('override')
      expect(logged(folder)).toEqual(['refused'])
      // A refusal that stands uses the pass up.
      if (pass === 'override') expect(folder.values.get('passOnce#')).toBeNull()
    }
  }
})

// The record

/**
 * The spawn of the `Agent` call `u1`, or of a message to the agent `resume`, through the handler. `type` is the agent's
 * type as it reaches the spawn.
 */
async function spawn(
  $: EngineInterface,
  {
    resume,
    holds = [],
    agentId = 'a7',
    type = 'orchestra:writer',
    name,
  }: { resume?: string; holds?: readonly DispatchHold[]; agentId?: string; type?: string; name?: string } = {},
) {
  const e = {
    tool_use_id: 'u1',
    prompt: 'Go on.',
    description: 'build of S1',
    subagentType: type,
    provider: { plugin: 'orchestra@inline', tier: 'user' },
    parentModel: 'claude-opus-5-5',
    background: true,
    fork: false,
    ...(name === undefined ? {} : { name }),
    ...(resume === undefined ? {} : { resume: { agentId: resume } }),
  } as AgentSpawnInput
  const starts: AgentSpawnInput[] = []
  const goOn = (input: AgentSpawnInput): Promise<AgentSpawnResult> => {
    starts.push(input)
    return Promise.resolve({ model: 'claude-opus-5-5', agentId })
  }
  const run = { signal: new AbortController().signal, budget: { remainingMs: 40_000 }, know: () => undefined, goOn }
  return { result: await answerSpawn($, e, run, holds), starts }
}

/** One request of the agent's loop through the handler. */
const step = ($: EngineInterface, agentId: string, effort?: TurnStepInput['effort']) =>
  noteStep(
    $,
    { turnId: 't1', index: 0, model: 'claude-opus-5-5', messageCount: 1, agentId, ...(effort ? { effort } : {}) },
    { signal: new AbortController().signal, budget: { remainingMs: 40_000 }, know: () => undefined },
  )

const readRecord = (files: ReadonlyMap<string, string>): Record<string, unknown> =>
  JSON.parse(files.get(recordOf) ?? 'null') as Record<string, unknown>

/** Claude Code beneath the call, which starts the agent within it. */
const starting = ($: EngineInterface) => async (): Promise<ToolCallResult> => {
  await spawn($)
  return { result: 'started' }
}

/** The lines of the work's ledger. */
const ledgerOf = (files: ReadonlyMap<string, string>): unknown[] =>
  [...files]
    .filter(([path]) => path.startsWith(`${shop}/ledger/`))
    .flatMap(([, text]) => text.trim().split('\n'))
    .map((line) => JSON.parse(line) as unknown)

test('the record stands as dispatched before the call goes on, and its spawn, its first step and each step fill it', async () => {
  const folder = await folderOf({ orders: [build] })
  const seen: unknown[] = []
  const beneath = async (): Promise<ToolCallResult> => {
    seen.push(readRecord(folder.files))
    return starting(folder.$)()
  }
  const { made } = await dispatch(folder.$, callFor(build), { beneath })
  expect(made).toHaveLength(1)
  const scratch = `${cache}/shop/shop-1/scratch/S1-BUILD`
  expect(seen).toEqual([
    {
      name: 'S1-BUILD',
      session: 'shop-1',
      state: 'dispatched',
      report: null,
      agentId: null,
      type: 'orchestra:writer',
      job: 'build',
      item: 'S1',
      tree: null,
      branch: null,
      rounds: 1,
      dispatchedAt: now,
      lastEventAt: null,
      created: [{ kind: 'scratch', path: scratch }],
      succeeds: null,
      isSentBack: false,
    },
  ])
  const tree = '/shop/.claude/worktrees/agent-a7'
  expect(readRecord(folder.files)).toMatchObject({
    state: 'dispatched',
    agentId: 'a7',
    model: 'claude-opus-5-5',
    tree,
    branch: 'worktree-agent-a7',
    lastEventAt: now,
    created: [
      { kind: 'scratch', path: scratch },
      { kind: 'tree', path: tree },
      { kind: 'branch', name: 'worktree-agent-a7' },
    ],
  })
  const index = { agentId: 'a7', workspace: '/shop', work: 'shop', name: 'S1-BUILD', type: 'orchestra:writer' }
  expect(await findStarted(folder.$, 'a7')).toEqual({
    kind: 'found',
    value: { ...index, session: 'shop-1', conversation: me, dispatchedAt: now },
  })
  // Its first step says it runs, at the effort the request carries. A later one writes no file, and when the agent was
  // last heard of stands in the state alone, for the next write of the record.
  await step(folder.$, 'a7', 'high')
  expect(readRecord(folder.files)).toMatchObject({ state: 'running', effort: 'high', lastEventAt: now })
  await folder.$.clock.sleep(60_000)
  const written = [...folder.files]
  await step(folder.$, 'a7', 'low')
  expect([...folder.files]).toEqual(written)
  expect(folder.values.get('lastEventAt#a7')).toBe(timeAt(Date.UTC(2026, 0, 2, 3, 5, 5)))
  // A loop that is no agent's of orchestra's leaves every record as it is.
  const before = [...folder.files]
  await step(folder.$, 'a9', 'low')
  expect([...folder.files]).toEqual(before)
})

test('the record names the agent whose work it takes up where the first block of its order does, and no other line', async () => {
  const line = 'Succeeds: S0-BUILD'
  const cases = [
    [build, (text: string) => text.replace('Round: 1\n', `Round: 1\n${line}\n`), 'S0-BUILD'],
    // As `brief` reads the line too, where a hand left a space behind the name.
    [build, (text: string) => text.replace('Round: 1\n', `Round: 1\n${line} \n`), 'S0-BUILD'],
    [build, (text: string) => text, null],
    // The same words in the notes, and in a block after the first.
    [{ ...build, notes: line }, (text: string) => text, null],
    [build, (text: string) => text.replace('Round: 1\n', `Round: 1\n\n${line}\n`), null],
  ] as const
  for (const [order, changed, succeeds] of cases) {
    const folder = await folderOf({ orders: [order] })
    const path = briefFile(shop, 'S1-BUILD')
    folder.files.set(path, changed(folder.files.get(path) ?? ''))
    // As the dispatch wrote it, before the spawn adds what Claude Code gives.
    const seen: unknown[] = []
    const beneath = (): Promise<ToolCallResult> => {
      seen.push(readRecord(folder.files).succeeds)
      return Promise.resolve({ result: 'started' })
    }
    await dispatch(folder.$, callFor(build), { beneath })
    expect([order, seen]).toEqual([order, [succeeds]])
  }
})

test("the spawn writes the agent's index and its record's id before anything that can fail, under the type that starts", async () => {
  const folder = await folderOf({ orders: [build] })
  const set = (ref: { key: string }, value: unknown) =>
    ref.key === 'startedAgents'
      ? Promise.reject(new Error('planted'))
      : folder.$.state.set(ref as never, value as never)
  const $ = { ...folder.$, state: { ...folder.$.state, set } } as unknown as EngineInterface
  // A hook of another plugin above orchestra's changed the type the agent starts as.
  const beneath = async (): Promise<ToolCallResult> => {
    await spawn($, { type: 'orchestra:runner' })
    return { result: 'started' }
  }
  const broke = await dispatch($, callFor(build), { beneath }).then(
    () => 'went on',
    (error: unknown) => String(error),
  )
  expect(broke).toBe('Error: planted')
  expect(await findStarted(folder.$, 'a7')).toMatchObject({
    kind: 'found',
    value: { name: 'S1-BUILD', type: 'orchestra:runner' },
  })
  // Its record holds its id, so nothing takes the agent for one that never started.
  expect(readRecord(folder.files)).toMatchObject({ agentId: 'a7', model: 'claude-opus-5-5' })
})

test('in a linked worktree the record names the tree under the main checkout, where Claude Code makes it', async () => {
  const cases = [
    // The session runs in a linked worktree of the checkout `/main`, and in the main checkout itself.
    [{ mainRoot: '/main' }, '/main'],
    [{}, '/shop'],
  ] as const
  for (const [given, root] of cases) {
    const folder = await folderOf({ orders: [build], files: { '/main/a.txt': '' } })
    const $ = {
      ...folder.$,
      vcs: { detect: () => Promise.resolve({ ...checkout, ...given }) },
    } as unknown as EngineInterface
    await dispatch($, callFor(build), { beneath: starting($) })
    const tree = `${root}/.claude/worktrees/agent-a7`
    expect(readRecord(folder.files)).toMatchObject({
      tree,
      branch: 'worktree-agent-a7',
      created: [expect.anything(), { kind: 'tree', path: tree }, { kind: 'branch', name: 'worktree-agent-a7' }],
    })
  }
})

test('an agent the list gives as waiting runs, and one it gives as completed does not, also where its record reads running', async () => {
  const folder = await folderOf({ orders: [build] })
  await dispatch(folder.$, callFor(build), { beneath: starting(folder.$) })
  await step(folder.$, 'a7', 'high')
  const record = readRecord(folder.files) as unknown as Helper
  folder.listed.push({ id: 'a7', name: 'S1-BUILD', status: 'waiting', type: 'orchestra:writer' } as AgentInfo)
  expect(await runs(folder.$, record)).toBe(true)
  folder.listed.splice(0, 1, { id: 'a7', name: 'S1-BUILD', status: 'completed', type: 'orchestra:writer' } as AgentInfo)
  expect([record.state, await runs(folder.$, record)]).toEqual(['running', false])
  // Where the list names it no more, it runs since this process started it, by its id.
  folder.listed.splice(0, 1)
  expect(await runs(folder.$, record)).toBe(true)
})

test('where the call does not start the agent, its record goes, so that its name is free again', async () => {
  const folder = await folderOf({ orders: [build] })
  const no = (): Promise<ToolCallResult> => Promise.resolve({ deny: 'A hook of another plugin said no.' })
  const denied = await dispatch(folder.$, callFor(build), { beneath: no })
  expect([denied.deny, folder.files.has(recordOf)]).toEqual(['A hook of another plugin said no.', false])
  const failed = { isError: true, result: 'It broke.', text: 'It broke.' } as const
  const broke = await dispatch(folder.$, callFor(build), { beneath: () => Promise.resolve(failed) })
  // Any error but the limit's is passed on as it came.
  expect([broke.result, folder.files.has(recordOf)]).toEqual([failed, false])
  // A hook of another plugin beneath settles the call with a plain result, and no agent starts.
  const settled = await dispatch(folder.$, callFor(build))
  expect([settled.result, folder.files.has(recordOf)]).toEqual([{ result: 'started' }, false])
  expect((await dispatch(folder.$, callFor(build), { beneath: starting(folder.$) })).made).toHaveLength(1)
  expect(folder.files.has(recordOf)).toBe(true)
})

test('where the call is interrupted, or breaks beneath, before the agent starts, its record goes too', async () => {
  const folder = await folderOf({ orders: [build] })
  // The person interrupts while Claude Code makes the agent's tree, which aborts the handler's signal as well.
  const stopped = { isError: true, result: 'Interrupted.', text: 'Interrupted.' } as const
  const interrupted = await dispatch(folder.$, callFor(build), {
    beneath: (_call, interrupt) => {
      interrupt()
      return Promise.resolve(stopped)
    },
  })
  expect([interrupted.result, folder.files.has(recordOf)]).toEqual([stopped, false])
  const broke = await dispatch(folder.$, callFor(build), {
    beneath: () => Promise.reject(new Error('A hook beneath broke.')),
  }).then(
    () => 'went on',
    (error: unknown) => String(error),
  )
  expect([broke, folder.files.has(recordOf)]).toEqual(['Error: A hook beneath broke.', false])
  expect((await dispatch(folder.$, callFor(build))).made).toHaveLength(1)
})

test('where the record cannot be made, nothing starts, and the answer says so and that the call may be made again', async () => {
  const folder = await folderOf({ orders: [build] })
  folder.holdFile(recordOf, 'EPERM', Infinity)
  const { made, deny } = await dispatch(folder.$, callFor(build))
  expect(made).toEqual([])
  expect(deny).toStartWith('S1-BUILD did not start, since orchestra could not write its record. ')
  expect(deny).toContain(recordOf)
  expect(deny).toEndWith(' The Agent call may be made again.')
})

test('a record that another program holds after a call that started nothing is a fault', async () => {
  const folder = await folderOf({ orders: [build] })
  const remove = () => Promise.reject(new Error('EPERM: operation not permitted, unlink failed: EPERM'))
  const $ = { ...folder.$, fs: { ...folder.$.fs, remove } } as unknown as EngineInterface
  const beneath = () => Promise.resolve({ deny: 'A hook of another plugin said no.' })
  const failed = await dispatch($, callFor(build), { beneath }).then(
    () => 'went on',
    (error: unknown) => String(error),
  )
  expect(failed).toContain('remove the record of an agent that did not start')
})

test("the call answers only once the spawn's writes are done, so that the record holds the agent's id", async () => {
  const folder = await folderOf({ orders: [build] })
  /** Lets other work run for this many turns of the queue of promises. */
  const turns = async (count: number): Promise<void> => {
    for (let turn = 0; turn < count; turn += 1) await Promise.resolve()
  }
  // The index is written slowly, as where the disk is busy, and Claude Code answers the call once the agent has started.
  const write = async (path: string, text: string): Promise<void> => {
    if (path.includes('/started/')) await turns(200)
    return folder.$.fs.write(path, text)
  }
  const $ = { ...folder.$, fs: { ...folder.$.fs, write } } as unknown as EngineInterface
  const beneath = async (): Promise<ToolCallResult> => {
    const writes = spawn($)
    // The spawn has gone on and taken the call: its writes go on while Claude Code answers.
    await turns(20)
    void writes.catch(() => undefined)
    return { result: 'started' }
  }
  const { result } = await dispatch($, callFor(build), { beneath })
  expect(result).toEqual({ result: 'started' })
  expect(readRecord(folder.files)).toMatchObject({ agentId: 'a7' })
})

test('an agent that started keeps its record, though its call then ends in error or breaks beneath', async () => {
  const failed = { isError: true, result: 'It broke.', text: 'It broke.' } as const
  for (const ending of [() => Promise.resolve(failed), () => Promise.reject(new Error('It broke beneath.'))]) {
    const folder = await folderOf({ orders: [build] })
    const beneath = async (): Promise<ToolCallResult> => {
      await spawn(folder.$)
      return ending()
    }
    await dispatch(folder.$, callFor(build), { beneath }).catch(() => undefined)
    expect(readRecord(folder.files)).toMatchObject({ name: 'S1-BUILD', agentId: 'a7' })
  }
})

test("a dispatch Claude Code's limit keeps back waits in the ledger under slot, and its answer says so", async () => {
  const folder = await folderOf({ orders: [build] })
  const limit =
    'Concurrent subagent limit reached. You can run 2 subagents at once. Do not retry. If the user wants more concurrent subagents, ask them to increase CLAUDE_CODE_MAX_CONCURRENT_SUBAGENTS.'
  const { made, deny } = await dispatch(folder.$, callFor(build), {
    beneath: () => Promise.resolve({ isError: true, result: limit, text: limit }),
  })
  expect(made).toHaveLength(1)
  expect(deny).toContain('the dispatch of S1-BUILD waits in the ledger as L-1')
  expect(deny).toContain('Orchestra names it once an agent ends')
  const entry = {
    id: 'L-1',
    event: 'open',
    kind: 'dispatch',
    trigger: 'slot',
    agent: 'S1-BUILD',
    holder: 'coordinator',
  }
  expect(ledgerOf(folder.files)).toEqual([expect.objectContaining(entry)])
  expect(folder.files.has(recordOf)).toBe(false)
})

// The person's stop falling while a dispatch is under way

const stopSentence = 'The person has stopped the work: it waits until they go on.'
/** What the call's result says where the stop fell as S1-BUILD started, and it was stopped, or it was not and why. */
const stoppedS1 =
  "S1-BUILD started while the person's stop was being set, so orchestra stopped it at once, and it does no work now: its work goes on in a new order, by brief with after, once the person goes on."
const unstoppedS1 = (reason: string) =>
  "S1-BUILD started while the person's stop was being set, and orchestra could not stop it, so it works on: stop it with TaskStop." +
  (reason === '' ? '' : ` Claude Code answered: ${reason}`)

/** A planted entry that holds nothing for its first `free` asks, as a stop that falls after them, and holds every later. */
function stopAfter(free: number): DispatchHold {
  const asked = { count: 0 }
  return {
    name: 'planted',
    ask: () => {
      asked.count += 1
      return Promise.resolve(asked.count > free ? { trigger: 'go-on', sentence: stopSentence } : null)
    },
  }
}

/** Claude Code beneath the call, which hands the spawn the holds and answers the call as its spawn went. */
const startingUnder = ($: EngineInterface, holds: readonly DispatchHold[]) => async (): Promise<ToolCallResult> => {
  const { result } = await spawn($, { holds })
  return result.deny === undefined ? { result: 'started' } : { isError: true, result: result.deny, text: result.deny }
}

test('a stop that falls between the call and its spawn refuses the start, holds the call and frees the name', async () => {
  const folder = await folderOf({ orders: [build] })
  const holds = [stopAfter(1)]
  const { result } = await dispatch(folder.$, callFor(build), { holds, beneath: startingUnder(folder.$, holds) })
  expect(result).toEqual({ isError: true, result: stopSentence, text: stopSentence })
  expect(folder.files.has(recordOf)).toBe(false)
  expect(folder.files.has(`${data}/started/a7.json`)).toBe(false)
  expect(ledgerOf(folder.files)).toEqual([
    expect.objectContaining({ id: 'L-1', kind: 'dispatch', trigger: 'go-on', agent: 'S1-BUILD' }),
  ])
})

test('a stop that falls while Claude Code makes the agent stops it at once, and the call says so', async () => {
  const folder = await folderOf({ orders: [build] })
  const stops: unknown[] = []
  const call = (args: unknown) => {
    stops.push(args)
    return Promise.resolve({ result: 'Successfully stopped task' })
  }
  const $ = { ...folder.$, tool: { ...folder.$.tool, call } } as unknown as EngineInterface
  const holds = [stopAfter(2)]
  const { result } = await dispatch($, callFor(build), { holds, beneath: startingUnder($, holds) })
  expect(stops).toEqual([{ tool: 'TaskStop', task_id: 'a7' }])
  expect(result).toEqual({ result: 'started', context: [stoppedS1] })
  // It started: its name is used up, and nothing asks for the same call again.
  expect(readRecord(folder.files)).toMatchObject({ agentId: 'a7' })
  expect(ledgerOf(folder.files)).toEqual([])
})

/** The `TaskStop` calls an engine was asked for, and that engine, whose `TaskStop` answers as `answer` gives. */
function stopping(
  folder: Awaited<ReturnType<typeof folderOf>>,
  answer: () => Promise<ToolCallResult> = () => Promise.resolve({ result: 'Successfully stopped task' }),
) {
  const stops: unknown[] = []
  const call = (args: unknown) => {
    stops.push(args)
    return answer()
  }
  return { stops, $: { ...folder.$, tool: { ...folder.$.tool, call } } as unknown as EngineInterface }
}

/** A planted entry whose first ask breaks, as where the stop's file cannot be read, and that holds nothing after it. */
function breaksFirst(): DispatchHold {
  const asked = { count: 0 }
  return {
    name: 'planted',
    ask: () => {
      asked.count += 1
      return asked.count === 1 ? Promise.reject(new Error('planted')) : Promise.resolve(null)
    },
  }
}

test('a hold that breaks before the spawn keeps nothing from being written, and the fault is thrown once it started', async () => {
  // An ordered dispatch, and one whose dispatch handler broke so that its spawn comes with no call in flight.
  for (const isOrdered of [true, false]) {
    const folder = await folderOf({ orders: [build] })
    const thrown: string[] = []
    const spawned = () =>
      spawn(folder.$, { holds: [breaksFirst()], ...(isOrdered ? {} : { name: 'S1-BUILD' }) }).then(
        ({ starts }) => starts.length,
        (error: unknown) => (thrown.push(String(error)), 1),
      )
    if (isOrdered) {
      const beneath = async (): Promise<ToolCallResult> => {
        await spawned()
        return { result: 'started' }
      }
      expect((await dispatch(folder.$, callFor(build), { beneath })).result).toEqual({ result: 'started' })
    } else expect(await spawned()).toBe(1)
    expect([isOrdered, thrown]).toEqual([isOrdered, ['Error: planted']])
    expect(readRecord(folder.files)).toMatchObject({ agentId: 'a7' })
    expect(folder.files.has(`${data}/started/a7.json`)).toBe(true)
  }
})

test('a hold that breaks hides no hold after it, and the start is refused', async () => {
  const folder = await folderOf({ orders: [build] })
  const broken: DispatchHold = { name: 'broken', ask: () => Promise.reject(new Error('planted')) }
  const { result, starts } = await spawn(folder.$, { name: 'S9-BUILD', holds: [broken, stopAfter(0)] })
  expect([result, starts]).toEqual([{ deny: stopSentence }, []])
})

test('a stop that falls while Claude Code makes an agent stops it, whichever way it starts', async () => {
  const index = { [`${data}/started/a7.json`]: JSON.stringify(startedA7) }
  const record = {
    [recordOf]: JSON.stringify({ name: 'S1-BUILD', session: 'shop-1', state: 'reported', report: null }),
  }
  const cases = [
    // A message to an ended agent of an order, and to one that no index names.
    ['message', { ...index, ...record }, { resume: 'a7' }],
    ['unindexed message', {}, { resume: 'a7' }],
    // An agent a pass let out without an order, with a name and without one.
    ['unordered', {}, { name: 'S9-BUILD' }],
    ['nameless', {}, {}],
  ] as const
  for (const [what, files, given] of cases) {
    const folder = await folderOf({ orders: [build], files })
    const { stops, $ } = stopping(folder)
    const { starts } = await spawn($, { ...given, holds: [stopAfter(1)] })
    expect([what, starts.length, stops]).toEqual([what, 1, [{ tool: 'TaskStop', task_id: 'a7' }]])
  }
})

test('an agent a message started that the last look cannot stop is a fault, since no Agent call says so', async () => {
  const folder = await folderOf({
    orders: [build],
    files: {
      [`${data}/started/a7.json`]: JSON.stringify(startedA7),
      [recordOf]: JSON.stringify({ name: 'S1-BUILD', session: 'shop-1', state: 'reported', report: null }),
    },
  })
  const refused = { isError: true, result: 'No task a7 is running.', text: 'No task a7 is running.' } as const
  const { $ } = stopping(folder, () => Promise.resolve(refused))
  const thrown = await spawn($, { resume: 'a7', holds: [stopAfter(1)] }).then(
    () => null,
    (error: unknown) => error as StepFailed,
  )
  expect([thrown?.step, String((thrown?.cause as Error | undefined)?.message)]).toEqual([
    dispatchSteps.stopAtStart,
    unstoppedS1(refused.text),
  ])
  // Where TaskStop stops it, nothing is amiss.
  const stopped = stopping(folder)
  expect((await spawn(stopped.$, { resume: 'a7', holds: [stopAfter(1)] })).starts).toHaveLength(1)
})

test("a dispatch's spawn writes its record and closes its waiting entries before the call answers, also where it is abandoned", async () => {
  const waiting = { id: 'L-1', at, event: 'open', holder: 'coordinator', text: 'Waits.', kind: 'dispatch' }
  const line = JSON.stringify({ ...waiting, trigger: 'slot', agent: 'S1-BUILD' })
  const folder = await folderOf({ orders: [build], files: { [`${shop}/ledger/0001.jsonl`]: `${line}\n` } })
  const closed: unknown[] = []
  // In the foreground, the call answers at the agent's end. The person interrupts the call as Claude Code starts the
  // agent, which aborts the call's signal and not the spawn's.
  const beneath = async (_call: ToolCallInput, interrupt: () => void): Promise<ToolCallResult> => {
    interrupt()
    await spawn(folder.$)
    closed.push(...ledgerOf(folder.files).filter((one) => (one as { event: string }).event === 'close'))
    return { result: 'started' }
  }
  await dispatch(folder.$, callFor(build), { beneath })
  expect(closed).toEqual([expect.objectContaining({ id: 'L-1', how: 'started' })])
  expect(readRecord(folder.files)).toMatchObject({ agentId: 'a7' })
})

test('the call says the agent was stopped as it started only where TaskStop stopped it or Claude Code lists it as ended', async () => {
  const refused = { isError: true, result: 'No task a7 is running.', text: 'No task a7 is running.' } as const
  const cases = [
    [() => Promise.resolve(refused), [], unstoppedS1(refused.text)],
    [() => Promise.resolve({ deny: 'Not now.' }), [], unstoppedS1('Not now.')],
    [
      () => Promise.reject(new Error('It broke.')),
      [],
      unstoppedS1('It broke.'),
    ],
    // The stop got there first, or the agent ended its turn as it was stopped.
    [() => Promise.resolve(refused), ['killed'], stoppedS1],
    [() => Promise.resolve(refused), ['idle'], stoppedS1],
  ] as const
  for (const [answer, statuses, note] of cases) {
    const folder = await folderOf({ orders: [build] })
    for (const status of statuses) {
      folder.listed.push({ id: 'a7', name: 'S1-BUILD', status, type: 'orchestra:writer' } as AgentInfo)
    }
    const { $ } = stopping(folder, answer)
    const holds = [stopAfter(2)]
    const { result } = await dispatch($, callFor(build), { holds, beneath: startingUnder($, holds) })
    expect(result).toEqual({ result: 'started', context: [note] })
  }
})

test('a dispatch or a message held again finds its open entry, and opens no second one', async () => {
  const folder = await folderOf({
    orders: [build],
    files: {
      [`${data}/started/a7.json`]: JSON.stringify({ ...startedA7, name: 'S2-BUILD' }),
      [`${shop}/agents/S2-BUILD.json`]: JSON.stringify({ name: 'S2-BUILD', session: 'shop-1', state: 'reported' }),
    },
  })
  const limit = 'Concurrent subagent limit reached. You can run 2 subagents at once.'
  const atLimit = () => Promise.resolve({ isError: true, result: limit, text: limit } as const)
  for (let time = 0; time < 2; time += 1) {
    expect((await dispatch(folder.$, callFor(build), { holds: [stopAfter(0)] })).deny).toBe(stopSentence)
    expect((await dispatch(folder.$, callFor(build), { beneath: atLimit })).deny).toContain(
      'waits in the ledger as L-2',
    )
    expect((await spawn(folder.$, { resume: 'a7', holds: [stopAfter(0)] })).result).toEqual({ deny: stopSentence })
  }
  const opened = ledgerOf(folder.files).map((line) => {
    const { id, kind, trigger } = line as { id: string; kind: string; trigger: string }
    return [id, kind, trigger]
  })
  expect(opened).toEqual([
    ['L-1', 'dispatch', 'go-on'],
    ['L-2', 'dispatch', 'slot'],
    ['L-3', 'message', 'go-on'],
  ])
})

test('a conversation that does not hold the folder asks the holds too, and starts nothing where one holds', async () => {
  const folder = await folderOf({
    orders: [build],
    files: { [held]: JSON.stringify({ conversation: 'other', title: 'shop-1', work: 'shop' }) },
  })
  const { made, deny } = await dispatch(folder.$, callFor(build), { holds: [stopAfter(0)] })
  expect(made).toEqual([])
  // No ledger is this conversation's, so the answer says that nothing waits, and no entry is opened.
  expect(deny).toBe(
    "Nothing new starts until the person goes on, so S1-BUILD did not start. This conversation holds no session of orchestra's, so nothing waits for it in a ledger: make the same call again once the person goes on.",
  )
  expect(ledgerOf(folder.files)).toEqual([])
  // Where nothing holds, the call goes on as made.
  expect((await dispatch(folder.$, callFor(build))).made).toHaveLength(1)
})

/** The folder's file naming `holder`, with the index and the record of S1-BUILD as `a7`, which `by` sent out. */
const sentOutBy = (holder: string, by: string): Record<string, string> => ({
  [held]: JSON.stringify({ conversation: holder, title: null, work: 'shop' }),
  [`${data}/started/a7.json`]: JSON.stringify({
    agentId: 'a7',
    workspace: '/shop',
    work: 'shop',
    name: 'S1-BUILD',
    type: 'orchestra:writer',
    session: 'shop-1',
    conversation: by,
    dispatchedAt: at,
  }),
  [recordOf]: JSON.stringify({ name: 'S1-BUILD', session: 'shop-1', state: 'reported', report: null, agentId: 'a7' }),
})

test('a conversation that lost the folder starts no agent, by a call or by a message', async () => {
  const folder = await folderOf({ orders: [build], files: sentOutBy('other', me) })
  folder.values.set('heldWork#', 'shop')
  const called = await dispatch(folder.$, callFor(build))
  expect([called.made, called.deny]).toEqual([[], takeoverStrings.noAgent])
  const messaged = await spawn(folder.$, { resume: 'a7' })
  expect([messaged.starts, messaged.result]).toEqual([[], { deny: takeoverStrings.noAgent }])
  // One that no index names, as one a pass let out without an order.
  folder.files.delete(`${data}/started/a7.json`)
  const unindexed = await spawn(folder.$, { resume: 'a7' })
  expect([unindexed.starts, unindexed.result]).toEqual([[], { deny: takeoverStrings.noAgent }])
})

test('a conversation that never held the folder, and the one that a clear began, start agents as before', async () => {
  // Neither holds a work in its state, which a clear empties.
  for (const holder of ['other', 'before-the-clear']) {
    const folder = await folderOf({ orders: [build], files: sentOutBy(holder, holder) })
    expect([holder, (await dispatch(folder.$, callFor(build))).made.length]).toEqual([holder, 1])
    expect([holder, (await spawn(folder.$, { resume: 'a7' })).starts.length]).toEqual([holder, 1])
  }
})

test("where the folder's file is gone, nobody took the folder, so a conversation that held it is not refused", async () => {
  const folder = await folderOf({ orders: [build], files: sentOutBy(me, me) })
  folder.files.delete(held)
  folder.values.set('heldWork#', 'shop')
  const called = await dispatch(folder.$, callFor(build))
  expect([called.made.length, called.deny]).toEqual([1, ''])
  const messaged = await spawn(folder.$, { resume: 'a7' })
  expect([messaged.starts.length, messaged.result.deny]).toEqual([1, undefined])
})

test('once a dispatch that waited starts, its entries close whatever their trigger, and the next end names nothing', async () => {
  const opened = (id: string, fields: object) =>
    JSON.stringify({ id, at, event: 'open', holder: 'coordinator', text: 'Waits.', ...fields })
  const lines = [
    opened('L-1', { kind: 'dispatch', trigger: 'slot', agent: 'S1-BUILD' }),
    opened('L-2', { kind: 'dispatch', trigger: 'go-on', agent: 'S1-BUILD' }),
    opened('L-3', { kind: 'question', agent: 'S2-BUILD' }),
    opened('L-4', { kind: 'dispatch', trigger: 'go-on', agent: 'S2-BUILD' }),
    opened('L-5', { kind: 'question', agent: 'S1-BUILD' }),
  ]
  const folder = await folderOf({ orders: [build], files: { [`${shop}/ledger/0001.jsonl`]: `${lines.join('\n')}\n` } })
  const { result } = await dispatch(folder.$, callFor(build), { beneath: starting(folder.$) })
  expect(result).toEqual({ result: 'started' })
  const closes = ledgerOf(folder.files).filter((line) => (line as { event: string }).event === 'close')
  const evidence = `The agent S1-BUILD started at ${now}.`
  // Another agent's entries, and a question, stay open.
  expect(closes).toEqual(['L-1', 'L-2'].map((id) => ({ id, at: now, event: 'close', how: 'started', evidence })))
  // The agent ends, and no dispatch waits for a free place any more.
  const submitted: string[] = []
  const prompt = { submit: ({ text }: { text: string }) => (submitted.push(text), Promise.resolve({ text })) }
  const $ = { ...folder.$, prompt } as unknown as EngineInterface
  const e = {
    agentId: 'a7',
    subagentType: 'orchestra:writer',
    status: 'stopped',
    provider: { plugin: 'orchestra@inline', tier: 'user' },
    text: '',
  }
  const run = { signal: new AbortController().signal, budget: { remainingMs: 40_000 }, know: () => undefined }
  const goOn = (input: AgentReportInput) => Promise.resolve({ text: input.text })
  await answerReport($, e as unknown as AgentReportInput, { ...run, goOn })
  expect(submitted).toEqual([])
  expect(readRecord(folder.files)).toMatchObject({ state: 'stopped' })
})

// Through the registered mod, as Claude Code answers

/** A folder in which this conversation works on `shop`, with the order of S1-BUILD, answered as Claude Code would. */
async function registered(
  on: On,
  {
    answer = () => ({ result: 'started' }),
    planted = {},
  }: {
    answer?: (e: ToolCallInput) => ToolCallResult | Promise<ToolCallResult>
    planted?: Readonly<Record<string, () => unknown>>
  } = {},
) {
  const engine = makeCaller(worked(me))
  engine.files.set(briefFile(shop, 'S1-BUILD'), await renderOrder(build, []))
  // What a test plants in place of Claude Code's own answer.
  const others = ((event: string, ...rest: unknown[]) =>
    Object.hasOwn(planted, event) ? undefined : (on as (...all: unknown[]) => unknown)(event, ...rest)) as On
  answerFrom(engine, others, me)
  for (const [event, handler] of Object.entries(planted)) (on as (...all: unknown[]) => unknown)(event, handler)
  mock.env(on, { HOME: '/home/ada' })
  mock.clock(on, { now: Date.parse(at) })
  on('agent.list', () => ({ value: [] }))
  /** Each `Agent` call that reached Claude Code beneath the mod. */
  const reached: Record<string, unknown>[] = []
  on('tool.call', { tool: 'Agent' }, (_$, e) => {
    reached.push({ ...e })
    return answer(e)
  })
  return { engine, reached }
}

/**
 * Makes the folder's file unreadable and Claude Code's state refuse its next read, once `breakOnce` is called: the look
 * at whether another conversation took the folder then throws, as where the file is half written and the state does not
 * answer in time. The file is whole again as the state refuses.
 */
function breakTheLook(on: On, { files }: { readonly files: Map<string, string> }) {
  const once = { isOn: false, file: '' }
  on('state.get', { plugin: 'orchestra', key: 'heldWork' }, (_$, e, next) => {
    if (!once.isOn) return next(e)
    once.isOn = false
    files.set(held, once.file)
    return { deny: 'did not answer within 10000ms' }
  })
  return () => {
    once.isOn = true
    once.file = files.get(held) ?? ''
    files.set(held, '{')
  }
}

test('where the look at the folder breaks at the spawn of a call, the agent keeps its record, its name is used, and one fault is recorded', async ($, on) => {
  const breaking: { breakOnce?: () => void } = {}
  const { engine, reached } = await registered(on, {
    answer: async (e) => {
      breaking.breakOnce?.()
      const started = await $.agent.spawn({
        tool_use_id: e.tool_use_id,
        prompt: String((e as { readonly prompt?: unknown }).prompt),
        description: 'build of S1',
        subagentType: 'orchestra:writer',
        name: 'S1-BUILD',
        provider: { plugin: 'orchestra@inline', tier: 'user' },
        parentModel: 'claude-opus-5-5',
        background: true,
        fork: false,
      })
      return { result: `started ${String(started.agentId)}` }
    },
  })
  on('agent.spawn', () => ({ model: 'claude-opus-5-5', agentId: 'a7' }))
  breaking.breakOnce = breakTheLook(on, engine)
  const { result } = await $.tool.call({ tool: 'Agent', ...callFor(build) })
  expect(result).toBe('started a7')
  expect(JSON.parse(engine.files.get(recordOf) ?? '{}')).toMatchObject({ name: 'S1-BUILD', agentId: 'a7' })
  expect(engine.files.has(`${data}/started/a7.json`)).toBe(true)
  expect(faultsIn(engine)).toHaveLength(1)
  // A second call of the name starts nothing.
  const again = await $.tool.call({ tool: 'Agent', ...callFor(build) })
  expect([again.deny, reached.length]).toEqual([expect.stringContaining('has started already') as unknown, 1])
})

test("where the handler throws before it goes on, the call reaches Claude Code once, on the definition's model, and one fault is recorded", async ($, on) => {
  // A call of Claude Code's that gives no answer is a fault, where one it refuses by rule is none.
  // Claude Code's look at the folder by git gives no answer.
  const planted = Object.fromEntries([['process.run', () => ({ deny: 'did not answer within 10000ms' })]])
  const { engine, reached } = await registered(on, { planted })
  const { result } = await $.tool.call({ tool: 'Agent', ...callFor(build), model: 'fable', effort: 'low' })
  expect([result, reached.length]).toEqual(['started', 1])
  // As it was made, but that the model and the effort are its definition's.
  expect(reached[0]).toMatchObject(callFor(build))
  expect([reached[0]?.model, reached[0]?.effort]).toEqual([undefined, undefined])
  expect(faultsIn(engine)).toHaveLength(1)
})

test('where the handler throws before it goes on, the agent of an order still reads its order and files its report', async ($, on) => {
  // Claude Code's look at the folder by git gives no answer at the dispatch, and answers from then on.
  const looks = { count: 0 }
  const look = () => {
    looks.count += 1
    if (looks.count === 1) throw new Error('did not answer within 10000ms')
    return null
  }
  const planted = Object.fromEntries([['vcs.detect', look]])
  const { engine } = await registered(on, { planted })
  on('agent.spawn', (_$, e) => ({ model: 'claude-opus-5-5', agentId: e.name === 'S1-BUILD' ? 'a7' : 'a8' }))
  on('session.redact', (_$, e) => ({ value: e.text }))
  // Claude Code itself would ask about a read in the work's folder.
  on('tool.check', () => ({ decision: 'ask' as const }))
  await $.tool.call({ tool: 'Agent', ...callFor(build) })
  const provider = { plugin: 'orchestra@inline', tier: 'user' } as const
  const spawnOf = (name: string, toolUseId: string) =>
    $.agent.spawn({
      tool_use_id: toolUseId,
      prompt: callFor(build).prompt,
      description: 'build of S1',
      subagentType: 'orchestra:writer',
      name,
      provider,
      parentModel: 'claude-opus-5-5',
      background: true,
      fork: false,
    })
  expect((await spawnOf('S1-BUILD', 'u1')).agentId).toBe('a7')
  const read = await $.tool.check({ tool: 'Read', input: { file_path: briefFile(shop, 'S1-BUILD') }, agentId: 'a7' })
  expect(read.decision).toBe('allow')
  const filed = await $.tool.call({
    tool: 'mcp__orchestra__report',
    agentId: 'a7',
    status: 'done',
    summary: 'The till is built.',
    done: [],
    requirements: [],
    findings: [],
    questions: [],
    notVerified: [],
    wrongInBrief: [],
    besides: [],
    notTested: [],
    riskiestLine: 'src/till.ts :: total',
  })
  expect(filed.deny).toBeUndefined()
  expect(engine.files.has(`${shop}/reports/S1-BUILD.1.json`)).toBe(true)
  expect(faultsIn(engine)).toHaveLength(1)
  // An agent passed out without an order of its own keeps no record.
  expect((await spawnOf('S9-BUILD', 'u3')).agentId).toBe('a8')
  expect(engine.files.has(`${shop}/agents/S9-BUILD.json`)).toBe(false)
  expect(engine.files.has(`${data}/started/a8.json`)).toBe(false)
})

test("past a fault, an agent of orchestra's goes on without the call's model and effort, and any other as made", () => {
  const made = { tool: 'Agent', tool_use_id: 'u1', ...callFor(build) }
  const own = { ...made, model: 'fable', effort: 'low' } as unknown as ToolCallInput
  expect(onDefinition(own)).toEqual(made)
  const other = { tool: 'Agent', tool_use_id: 'u2', subagent_type: 'general-purpose', prompt: 'Look.', model: 'haiku' }
  const given = other as unknown as ToolCallInput
  expect(onDefinition(given)).toBe(given)
})

test('where the handler throws after it has gone on, the call reached Claude Code once, its result stands, and one fault is recorded', async ($, on) => {
  // Another plugin's hook refuses the call beneath, and the record of the start that did not happen cannot go.
  const { engine, reached } = await registered(on, { answer: () => ({ deny: 'A hook of another plugin said no.' }) })
  on('fs.remove', () => ({ deny: 'did not answer within 10000ms' }))
  const { deny } = await $.tool.call({ tool: 'Agent', ...callFor(build) })
  expect([deny, reached.length]).toEqual(['A hook of another plugin said no.', 1])
  expect(String(reached[0]?.prompt)).toStartWith('<documents>\n')
  expect(faultsIn(engine)).toHaveLength(1)
})

// A fault at an agent's start and at each request of its loop

/** What the spawn of S1-BUILD, `a7`, noted of it. */
const startedA7 = {
  agentId: 'a7',
  workspace: '/shop',
  work: 'shop',
  name: 'S1-BUILD',
  type: 'orchestra:writer',
  session: 'shop-1',
  conversation: me,
  dispatchedAt: at,
}

/** The registered mod over Claude Code's own start and request, which count how often each was reached. */
function beneathAgent(on: On, files: Readonly<Record<string, string>>) {
  const engine = makeCaller({ files: { ...worked(me).files, ...files } })
  answerFrom(engine, on, me)
  mock.env(on, { HOME: '/home/ada' })
  mock.clock(on, { now: Date.parse(at) })
  on('agent.list', () => ({ value: [] }))
  const reached = { spawn: 0, step: 0 }
  on('agent.spawn', () => {
    reached.spawn += 1
    return { model: 'claude-opus-5-5', agentId: 'a7' }
  })
  const done = { turnId: 't1', index: 0, answer: '', toolUses: [], stopReason: 'end_turn', usage: null } as const
  on('turn.step', async function* () {
    reached.step += 1
    yield* []
    return Promise.resolve(done)
  })
  return { engine, reached, done }
}

const resumed = {
  tool_use_id: 'u2',
  prompt: 'Blue.',
  description: 'build of S1',
  subagentType: 'orchestra:writer',
  provider: { plugin: 'orchestra@inline', tier: 'user' },
  parentModel: 'claude-opus-5-5',
  background: true,
  fork: false,
  resume: { agentId: 'a7' },
} as const

test('where the spawn handler throws before it goes on, the agent starts once, and one fault is recorded', async ($, on) => {
  const { engine, reached } = beneathAgent(on, { [`${data}/started/a7.json`]: '{' })
  const started = await $.agent.spawn(resumed)
  expect([started.agentId, reached.spawn]).toEqual(['a7', 1])
  expect(faultsIn(engine)).toHaveLength(1)
})

test('where the look at the folder breaks at the start by a message, the round is counted, and one fault is recorded', async ($, on) => {
  const { engine, reached } = beneathAgent(on, {
    [`${data}/started/a7.json`]: JSON.stringify(startedA7),
    [recordOf]: JSON.stringify({ name: 'S1-BUILD', session: 'shop-1', state: 'reported', report: null, agentId: 'a7' }),
  })
  const breakOnce = breakTheLook(on, engine)
  breakOnce()
  const started = await $.agent.spawn(resumed)
  expect([started.agentId, reached.spawn]).toEqual(['a7', 1])
  expect(JSON.parse(engine.files.get(recordOf) ?? '{}')).toMatchObject({ state: 'running', rounds: 2 })
  expect(faultsIn(engine)).toHaveLength(1)
})

test('where the spawn handler throws after it has gone on, the start stands as Claude Code made it, and one fault is recorded', async ($, on) => {
  const { engine, reached } = beneathAgent(on, {
    [`${data}/started/a7.json`]: JSON.stringify(startedA7),
    [recordOf]: JSON.stringify({ name: 'S1-BUILD', session: 'shop-1', state: 'reported', report: null, agentId: 'a7' }),
  })
  on('state.set', { plugin: 'orchestra', key: 'startedAgents' }, () => ({ deny: 'did not answer within 10000ms' }))
  const started = await $.agent.spawn(resumed)
  expect([started.agentId, started.model, reached.spawn]).toEqual(['a7', 'claude-opus-5-5', 1])
  expect(faultsIn(engine)).toHaveLength(1)
})

test("where the step's handler throws, the request goes on once, and one fault is recorded", async ($, on) => {
  const { engine, reached, done } = beneathAgent(on, {
    [`${data}/started/a7.json`]: JSON.stringify(startedA7),
    [recordOf]: JSON.stringify({ name: 'S1-BUILD', session: 'shop-1', state: 'reported', report: null, agentId: 'a7' }),
  })
  // Started again by a message in this process, the agent is heard of at each request, which the state then refuses.
  const refusal = { isOn: false }
  on('state.set', { plugin: 'orchestra', key: 'lastEventAt' }, () =>
    refusal.isOn ? { deny: 'did not answer within 10000ms' } : { value: { isSet: true, version: 1 } },
  )
  await $.agent.spawn(resumed)
  refusal.isOn = true
  const stream = $.turn.step({ turnId: 't1', index: 0, model: 'claude-opus-5-5', messageCount: 1, agentId: 'a7' })
  expect(await stream.next()).toEqual({ done: true, value: done })
  expect(reached.step).toBe(1)
  expect(faultsIn(engine)).toHaveLength(1)
})

test('where the work cannot be read at a dispatch, the call goes on once on its definition, and one fault is recorded', async ($, on) => {
  const { engine, reached } = await registered(on)
  engine.files.set(`${shop}/work.json`, '{')
  const { result } = await $.tool.call({ tool: 'Agent', ...callFor(build), model: 'fable' })
  expect([result, reached.length, reached[0]?.model]).toEqual(['started', 1, undefined])
  expect(faultsIn(engine)).toHaveLength(1)
})

// A hook that is no agent's: what breaks beneath it after `next` is Claude Code's own.

test("a failure beneath the end of a session is no fault of orchestra's, and nothing beneath runs twice", async ($, on) => {
  const engine = makeCaller(worked(me))
  // Claude Code's own end of a session is this test's, below.
  const others = ((event: string, ...rest: unknown[]) =>
    event === 'session.end' ? undefined : (on as (...all: unknown[]) => unknown)(event, ...rest)) as On
  answerFrom(engine, others, me)
  mock.env(on, { HOME: '/home/ada' })
  mock.clock(on, { now: Date.parse(at) })
  let ends = 0
  on('session.end', () => {
    ends += 1
    return Promise.reject(new Error('the end broke beneath'))
  })
  const isFailed = await $.session.end({ reason: 'clear', sessionId: me, resume: { id: me } }).then(
    () => false,
    () => true,
  )
  expect([isFailed, ends]).toEqual([true, 1])
  expect(faultsIn(engine)).toEqual([])
})
