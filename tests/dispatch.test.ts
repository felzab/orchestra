// The dispatch of an agent: the `Agent` call as orchestra's handler answers it. Each case that lets a call through counts
// the calls of `goOn`, and each refusal says that there was none.
import type { AgentInfo, EngineInterface, On, ToolCallInput, ToolCallResult } from 'claude-code'
import { expect, mock, test } from 'claude-code/testing'
import { jobs, typeOf, type Job } from '../mod/core/jobs.ts'
import { renderOrder, type Order } from '../mod/core/order.ts'
import { briefFile } from '../mod/core/paths.ts'
import type { PlannedItem, Session } from '../mod/core/records.ts'
import { answerAgentCall, onDefinition } from '../mod/events/dispatch.ts'
import { noteStarted, runs } from '../mod/io/agents.ts'
import { answerFrom, data, faultsIn, logged, makeCaller, me, recorded, worked } from './caller.ts'

const root = '/plugin'
const shop = `${data}/shop`
const goalAdditions = '/shop/.claude/orchestra/goals.md'
const personal = `${data}/my-settings.json`
const at = '2026-01-02T03:04:05+00:00'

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
    successor: [],
    checklists: [],
    notes: null,
  }
}

/** What Claude Code's look at a checkout gives. */
const checkout = { vcs: 'git', root: '/shop', revision: '0a1b2c3', branch: 'shop-1', defaultBranch: 'main' }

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

/** Makes the call through the handler, as the coordinator does unless an agent's id is given. */
async function dispatch($: EngineInterface, fields: Record<string, unknown>) {
  const e = { tool: 'Agent', tool_use_id: 'u1', ...fields } as unknown as ToolCallInput
  const calls: ToolCallInput[] = []
  const goOn = (call: ToolCallInput): Promise<ToolCallResult> => {
    calls.push(call)
    return Promise.resolve({ result: 'started' })
  }
  const run = { signal: new AbortController().signal, budget: { remainingMs: 40_000 }, know: () => undefined, goOn }
  const result = await answerAgentCall($, e, run)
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

test('a name that has started is refused naming SendMessage and brief with after, by its record, the list or this process', async () => {
  const started = {
    listed: (folder: Awaited<ReturnType<typeof folderOf>>) => {
      folder.listed.push({ id: 'a1', name: 'S1-BUILD', status: 'completed', type: 'orchestra:writer' } as AgentInfo)
      return Promise.resolve()
    },
    record: (folder: Awaited<ReturnType<typeof folderOf>>) => {
      folder.files.set(`${shop}/agents/S1-BUILD.json`, '{}')
      return Promise.resolve()
    },
    noted: (folder: Awaited<ReturnType<typeof folderOf>>) => noteStarted(folder.$, 'shop', 'S1-BUILD'),
  }
  for (const [how, start] of Object.entries(started)) {
    const folder = await folderOf({ orders: [build] })
    await start(folder)
    const { made, deny } = await dispatch(folder.$, callFor(build))
    expect([how, made]).toEqual([how, []])
    expect(deny).toContain('"S1-BUILD" has started already: send it more work with SendMessage')
    expect(deny).toContain('call brief with after="S1-BUILD"')
    expect(deny).not.toContain('override')
  }
})

test("a started name in another case, or one that holds a path, opens no running agent's order", async () => {
  const folder = await folderOf({ orders: [build] })
  await noteStarted(folder.$, 'shop', 'S1-BUILD')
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

test('a call for the strongest model runs on it where the entry allows the job, and is refused where it does not', async () => {
  const plan = orderOf('build', { isPlanSession: true })
  const allows = { [personal]: JSON.stringify({ strongestModelFor: 'plans-and-designs' }) }
  const allowed = await folderOf({ session: { name: 'shop-plan' }, orders: [plan], files: allows })
  const ran = await dispatch(allowed.$, { ...callFor(plan), model: 'fable' })
  expect([ran.made.length, ran.made[0]?.model, ran.made[0]?.effort]).toEqual([1, 'fable', 'high'])
  for (const [session, files, value] of [
    [{}, allows, 'plans-and-designs'],
    [{ name: 'shop-plan' }, {}, 'nothing'],
  ] as const) {
    const folder = await folderOf({ session, orders: [plan], files })
    const { made, deny } = await dispatch(folder.$, { ...callFor(plan), model: 'fable' })
    expect(made).toEqual([])
    expect(deny).toContain(`entry strongestModelFor stands at "${value}"`)
    expect(deny).not.toContain('override')
  }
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
      expect(folder.values.get('startedAgents#shop/S1-BUILD')).toBeUndefined()
      if (pass === 'override') expect(folder.values.get('passOnce#')).toBeNull()
    }
  }
})

test('neither override nor unchecked passes a name that has started or the strongest model the entry refuses', async () => {
  const refusals = {
    started: async (folder: Awaited<ReturnType<typeof folderOf>>) => {
      await noteStarted(folder.$, 'shop', 'S1-BUILD')
      return callFor(build)
    },
    strongest: () => Promise.resolve({ ...callFor(build), model: 'fable' }),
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

// The start noted

test("after a dispatch goes on, the agent counts as running though Claude Code's list names nothing", async () => {
  const { $ } = await folderOf({ orders: [build] })
  const record = { name: 'S1-BUILD', session: 'shop-1', state: 'dispatched', report: null, agentId: null } as const
  expect(await runs($, 'shop', record)).toBe(false)
  expect((await dispatch($, callFor(build))).made).toHaveLength(1)
  expect(await runs($, 'shop', record)).toBe(true)
})

// Through the registered mod, as Claude Code answers

/** A folder in which this conversation works on `shop`, with the order of S1-BUILD, answered as Claude Code would. */
async function registered(on: On, list: () => { value: AgentInfo[] } | { deny: string } = () => ({ value: [] })) {
  const engine = makeCaller(worked(me))
  engine.files.set(briefFile(shop, 'S1-BUILD'), await renderOrder(build, []))
  answerFrom(engine, on, me)
  mock.env(on, { HOME: '/home/ada' })
  mock.clock(on, { now: Date.parse(at) })
  on('agent.list', list)
  /** Each `Agent` call that reached Claude Code beneath the mod. */
  const reached: Record<string, unknown>[] = []
  on('tool.call', { tool: 'Agent' }, (_$, e) => {
    reached.push({ ...e })
    return { result: 'started' }
  })
  return { engine, reached }
}

test("where the handler throws before it goes on, the call reaches Claude Code once, on the definition's model, and one fault is recorded", async ($, on) => {
  // A call of Claude Code's that gives no answer is a fault, where one it refuses by rule is none.
  const { engine, reached } = await registered(on, () => ({ deny: 'did not answer within 10000ms' }))
  const { result } = await $.tool.call({ tool: 'Agent', ...callFor(build), model: 'fable', effort: 'low' })
  expect([result, reached.length]).toEqual(['started', 1])
  // As it was made, but that the model and the effort are its definition's.
  expect(reached[0]).toMatchObject(callFor(build))
  expect([reached[0]?.model, reached[0]?.effort]).toEqual([undefined, undefined])
  expect(faultsIn(engine)).toHaveLength(1)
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
  const { engine, reached } = await registered(on)
  on('state.set', { plugin: 'orchestra', key: 'startedAgents' }, () => ({ deny: 'did not answer within 10000ms' }))
  const { result } = await $.tool.call({ tool: 'Agent', ...callFor(build) })
  expect([result, reached.length]).toEqual(['started', 1])
  expect(String(reached[0]?.prompt)).toStartWith('<documents>\n')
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
