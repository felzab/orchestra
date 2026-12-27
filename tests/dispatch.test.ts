// The dispatch of an agent: the `Agent` call as orchestra's handler answers it. Each case that lets a call through counts
// the calls of `goOn`, and each refusal says that there was none.
import type {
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
import type { PlannedItem, Session } from '../mod/core/records.ts'
import { timeAt } from '../mod/core/time.ts'
import type { DispatchHold } from '../mod/core/types.ts'
import { answerAgentCall, answerSpawn, noteStep } from '../mod/events/dispatch.ts'
import { answerReport } from '../mod/events/end.ts'
import { startSteps } from '../mod/ops/registry.ts'
import { briefGitTexts } from '../mod/text/brief-git.ts'
import { holdTexts } from '../mod/text/dispatch.ts'
import { takeoverStrings } from '../mod/text/takeover.ts'
import { findStarted } from '../mod/io/agents.ts'
import {
  answerFrom,
  data,
  faultsIn,
  held,
  inProject,
  logged,
  makeCaller,
  me,
  recorded,
  shownIn,
  withGit,
  worked,
} from './caller.ts'
import { loadLimit } from './engine.ts'
import { makeGit } from './git.ts'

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
    item: { ...item, paths: given.paths ?? item.paths },
    base: null,
    root,
    isPlanSession: given.isPlanSession ?? false,
    goalAdditions: null,
    places: [],
    requirements: [],
    workFolder: shop,
    treeSetup: { value: null, source: 'default' },
    earlier: null,
    checklists: [],
    notes: null,
  }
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
 * value for each member of a family, by its `id`, as Claude Code does, and its list of agents is empty.
 */
async function folderOf({ session = {}, orders = [], hasGit = true, files = {} }: Given = {}) {
  const work = session === null ? {} : worked(me, session).files
  const bare = makeCaller({ files: { ...work, ...guide, ...jobPages, [goalAdditions]: '# Our goals\n', ...files } })
  const engine = hasGit ? inProject(bare) : withGit(bare, makeGit(bare.files))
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
  const $ = {
    ...engine.$,
    state,
    plugin: { root },
    agent: { list: () => Promise.resolve([]) },
  } as unknown as EngineInterface
  /** What `override` leaves, and what `unchecked` leaves. */
  const passOnce = () => values.set('passOnce#', 'the person agreed')
  const switchOff = () => {
    values.set('heldWork#', 'shop')
    values.set('uncheckedSession#', 'shop-1')
  }
  return { ...engine, $, values, passOnce, switchOff }
}

/** The call `brief` gives for an order. */
const callFor = ({ name, job }: Order) => ({
  subagent_type: `orchestra:${typeOf(job)}`,
  name,
  description: `${job} of S1`,
  prompt: `Your order is the file \`${briefFile(shop, name)}\`.`,
  isolation: 'worktree' as const,
  model: 'opus' as const,
})

/** The same call for an agent that gets no tree. */
const treeless = (call: ReturnType<typeof callFor>) => ({ ...call, isolation: undefined })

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
  const result = await answerAgentCall($, e, run, holds, startSteps($))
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

// The order found, and the refusals

test("an order found by the call's name puts its prompt, model, effort and isolation in place, and goes on once", async () => {
  const { $, values } = await folderOf({ orders: [build] })
  values.set('mode#', 'default')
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

test('in auto and plan mode the call goes on untouched, and one that brief would not give now is refused naming each field', async () => {
  const review = orderOf('review-code')
  const reading = treeless(callFor(review))
  const free = { description: 'The till', run_in_background: true, requestMeta: {}, consent: {} }
  const cases: readonly (readonly [fields: Record<string, unknown>, agentModel: string, refusal: string | null])[] = [
    [{ ...callFor(build), ...free }, 'opus', null],
    [reading, 'opus', null],
    [{ ...callFor(build), model: 'sonnet' }, 'sonnet', null],
    // As where the person changed agentModel after brief gave the call.
    [callFor(build), 'sonnet', '"model" as "sonnet"'],
    [{ ...callFor(build), model: undefined }, 'opus', '"model" as "opus"'],
    [{ ...callFor(build), prompt: 'Build the till.' }, 'opus', `"prompt" as ${JSON.stringify(callFor(build).prompt)}`],
    [{ ...treeless(callFor(build)), cwd: '/elsewhere' }, 'opus', '"isolation" as "worktree" and no "cwd"'],
    [callFor(review), 'opus', 'no "isolation"'],
  ]
  for (const mode of ['auto', 'plan']) {
    for (const [fields, agentModel, refusal] of cases) {
      const files = { [personal]: JSON.stringify({ agentModel }) }
      const folder = await folderOf({ orders: [build, review], files })
      folder.values.set('mode#', mode)
      const { e, calls, deny } = await dispatch(folder.$, fields)
      if (refusal === null) {
        expect([mode, deny, calls.length]).toEqual([mode, '', 1])
        expect(calls[0]).toBe(e)
      } else {
        expect([mode, calls]).toEqual([mode, []])
        expect(deny).toContain(`make it again with ${refusal}.`)
        expect(deny).not.toContain('override')
      }
    }
    // One that the person lets through without an order goes on as it came too.
    const passed = await folderOf({ orders: [build] })
    passed.values.set('mode#', mode)
    passed.passOnce()
    const { e, calls } = await dispatch(passed.$, { ...callFor(build), name: 'S9-BUILD', model: 'fable' })
    expect(calls).toHaveLength(1)
    expect(calls[0]).toBe(e)
  }
})

test("a writer of the work's own documents alone gets no copy of the project, and a proof of them does", async () => {
  const draft = orderOf('build', { paths: [`${shop}/design/till.md`] })
  const proof = orderOf('proof', { paths: [`${shop}/design/till.md`] })
  for (const mode of ['default', 'auto']) {
    const folder = await folderOf({ orders: [draft, proof] })
    folder.values.set('mode#', mode)
    const made = [await dispatch(folder.$, treeless(callFor(draft))), await dispatch(folder.$, callFor(proof))]
    expect([mode, ...made.map(({ made: [call] }) => call?.isolation)]).toEqual([mode, undefined, 'worktree'])
    expect(made.map(({ deny }) => deny)).toEqual(['', ''])
  }
})

test('where Git stopped answering since the order was written, no agent goes into the folder of the person', async () => {
  const dubious = "fatal: detected dubious ownership in repository at '/shop'"
  const refusing = { run: () => Promise.resolve({ exitCode: 128, stdout: '', stderr: dubious }) }
  // The made-up caller has no git until it is given one.
  const { process: missing } = makeCaller().$
  for (const mode of ['default', 'auto']) {
    for (const [process, sentence] of [
      [refusing, briefGitTexts.gitUnreadable(dubious)],
      [missing, briefGitTexts.gitMissing],
    ] as const) {
      const folder = await folderOf({ orders: [build] })
      folder.values.set('mode#', mode)
      const $ = { ...folder.$, process } as unknown as EngineInterface
      const { made, deny } = await dispatch($, callFor(build))
      expect([mode, made]).toEqual([mode, []])
      expect(deny).toContain(sentence)
      expect(folder.files.has(recordOf)).toBe(false)
    }
  }
})

test('a call without an order, or of another type than its order, is refused saying what to call, and starts nothing', async () => {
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
  expect(other.deny).toContain('call again with the type orchestra:writer')
  // Each may be passed, and says so.
  for (const { deny } of [missing, nameless, other]) expect(deny).toContain('call "override"')
  expect(logged(folder)).toEqual(['refused', 'refused', 'refused'])
})

/** The record of S1-BUILD, and one of an agent that has ended. */
const recordOf = `${shop}/agents/S1-BUILD.json`
const ended = JSON.stringify({ name: 'S1-BUILD', session: 'shop-1', state: 'ended', report: null })

test("a name that holds a path opens no running agent's order", async () => {
  const folder = await folderOf({ orders: [build] })
  folder.files.set(recordOf, ended)
  /** As a file system reads a path, with `..` resolved. */
  const resolved = (path: string): string => {
    const parts: string[] = []
    for (const part of path.split('/')) {
      if (part === '..') parts.pop()
      else parts.push(part)
    }
    return parts.join('/')
  }
  const read = (path: string) => folder.$.fs.read(resolved(path))
  const $ = { ...folder.$, fs: { ...folder.$.fs, read } } as unknown as EngineInterface
  for (const name of ['../briefs/S1-BUILD', 'S1-BUILD/../S1-BUILD']) {
    const { made, deny } = await dispatch($, { ...callFor(build), name })
    expect([name, made]).toEqual([name, []])
    expect(deny).toContain('call brief')
  }
})

// The prompt, the model and the isolation

test('for each job the prompt holds the pages its order lists, the goal additions, the job page and the order', async () => {
  // Whoever checks a work without a plan gets the order alone, which tests/simple.test.ts holds.
  for (const job of jobs.filter((one) => one !== 'check')) {
    const order = orderOf(job)
    const folder = await folderOf({ orders: [order] })
    const { made } = await dispatch(folder.$, callFor(order))
    expect([job, made.length]).toEqual([job, 1])
    const [call = {}] = made
    // A writer gets a tree, and a runner on each job but research.
    const hasTree = typeOf(job) === 'writer' || (typeOf(job) === 'runner' && job !== 'research')
    expect([job, call.isolation]).toEqual([job, hasTree ? 'worktree' : undefined])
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

test('whoever reads a large work gets the page that its order names, in place of the page of its job', async () => {
  const reads = ['src/till.ts']
  const order: Order = { ...orderOf('review-proof'), reading: { stage: 'whole', number: 1, commit: null, paths: reads, reader: { asks: [], holds: [], reads } } }
  const large = `${root}/jobs/review-large.md`
  const folder = await folderOf({ orders: [order], files: { [large]: '# A large work\n' } })
  const [call] = (await dispatch(folder.$, callFor(order))).made
  const isOfJob = (source = '') => source.startsWith(`${root}/jobs/`)
  expect([documentsOf(call?.prompt).map(({ source }) => source), listedIn(folder.files.get(briefFile(shop, order.name)) ?? '')].map((all) => all.filter(isOfJob))).toEqual([[large], [large]])
})

test("a plan session's build gets the goals, an order's own paths choose its pages, and a page not there is left out", async () => {
  const plan = orderOf('build', { isPlanSession: true })
  const planning = (kind: 'plan' | 'build') => {
    const work = { ...recorded, kind, sessions: [{ ...recorded.sessions[0], name: 'shop-plan' }] }
    return folderOf({ orders: [plan], files: { [`${shop}/work.json`]: JSON.stringify(work) } })
  }
  const sources = async (folder: Awaited<ReturnType<typeof folderOf>>, order: Order) =>
    documentsOf((await dispatch(folder.$, callFor(order))).made[0]?.prompt).map(({ source }) => source)
  expect((await sources(await planning('plan'), plan))[0]).toBe(`${root}/guide/goals.md`)
  // Where the person has the plan built after all, its session keeps the name.
  expect(await sources(await planning('build'), plan)).not.toContain(`${root}/guide/goals.md`)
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
  // Without git there is no tree.
  const plain = await folderOf({ orders: [build], hasGit: false })
  expect((await dispatch(plain.$, callFor(build))).made[0]).not.toHaveProperty('isolation')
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
      // With nothing noted of it.
      const same = { tool: 'Agent', tool_use_id: 'u1', ...fields, model: 'fable', effort: 'low' }
      expect([pass, made]).toEqual([pass, [same]])
      expect(result).toEqual({ result: 'started' })
      expect(logged(folder)).toEqual([pass === 'override' ? 'overridden' : 'unchecked'])
      expect(folder.files.has(recordOf)).toBe(false)
      if (pass === 'override') expect(folder.values.get('passOnce#')).toBeNull()
    }
  }
})

test('neither override nor unchecked passes a name that has started', async () => {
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
  }
  for (const [what, prepare] of Object.entries(refusals)) {
    for (const pass of ['override', 'unchecked'] as const) {
      const folder = await folderOf({ orders: [build] })
      const fields = await prepare(folder)
      if (pass === 'override') folder.passOnce()
      else folder.switchOff()
      const { made, deny } = await dispatch(folder.$, fields)
      expect([what, pass, made]).toEqual([what, pass, []])
      expect(deny).toContain('"S1-BUILD" has started already: send it more work with SendMessage')
      expect(deny).toContain('call brief with after="S1-BUILD"')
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
    fails = false,
  }: {
    resume?: string
    holds?: readonly DispatchHold[]
    agentId?: string
    type?: string
    name?: string
    fails?: boolean
  } = {},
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
    return fails ? Promise.reject(new Error('did not start')) : Promise.resolve({ model: 'claude-opus-5-5', agentId })
  }
  const run = { signal: new AbortController().signal, budget: { remainingMs: 40_000 }, know: () => undefined, goOn }
  return { result: await answerSpawn($, e, run, holds, startSteps($)), starts }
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
  const scratch = `${cache}/shop/shop-1/scratch/S1-BUILD`
  const beneath = async (): Promise<ToolCallResult> => {
    // Its scratch folder stands empty before it starts.
    seen.push(await folder.$.fs.list(scratch), readRecord(folder.files))
    return starting(folder.$)()
  }
  const { made } = await dispatch(folder.$, callFor(build), { beneath })
  expect(made).toHaveLength(1)
  expect(seen).toEqual([
    [],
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
    created: [{ kind: 'tree', path: tree }],
  })
  const index = { work: 'shop', name: 'S1-BUILD', type: 'orchestra:writer', session: 'shop-1', conversation: me }
  expect(await findStarted(folder.$, 'a7')).toEqual({ kind: 'found', value: index })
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

test("the spawn writes the agent's index and its record's id before anything that can fail, under the type that starts", async () => {
  const folder = await folderOf({ orders: [build] })
  const set = (ref: { key: string }, value: unknown) =>
    ref.key === 'lastEventAt' ? Promise.reject(new Error('planted')) : folder.$.state.set(ref as never, value as never)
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
  const folder = await folderOf({ orders: [build], files: { '/main/a.txt': '' } })
  const checkout = {
    vcs: 'git',
    root: '/shop',
    mainRoot: '/main',
    revision: '0a1b2c3',
    branch: 'shop-1',
    defaultBranch: 'main',
    remote: null,
  }
  const $ = { ...folder.$, vcs: { detect: () => Promise.resolve(checkout) } } as unknown as EngineInterface
  await dispatch($, callFor(build), { beneath: starting($) })
  const tree = '/main/.claude/worktrees/agent-a7'
  expect(readRecord(folder.files)).toMatchObject({ tree, created: [{ kind: 'tree', path: tree }] })
})

test('where the call does not start the agent, however it ends, its record goes, so that its name is free again', async () => {
  const folder = await folderOf({ orders: [build] })
  const failed = { isError: true, result: 'It broke.', text: 'It broke.' } as const
  const ends: readonly [ToolCallResult, NonNullable<Beneath['beneath']>][] = [
    [{ deny: 'A hook beneath said no.' }, () => Promise.resolve({ deny: 'A hook beneath said no.' })],
    // Any error but the limit's is passed on as it came.
    [failed, () => Promise.resolve(failed)],
    // A hook of another plugin beneath settles the call with a plain result, and no agent starts.
    [{ result: 'started' }, () => Promise.resolve({ result: 'started' })],
    // The person interrupts while Claude Code makes the agent's tree, which aborts the handler's signal as well.
    [failed, (_call, interrupt) => (interrupt(), Promise.resolve(failed))],
    [{ deny: 'Error: It threw.' }, () => Promise.reject(new Error('It threw.'))],
  ]
  for (const [answer, beneath] of ends) {
    const given = await dispatch(folder.$, callFor(build), { beneath }).then(
      ({ result }) => result,
      (error: unknown) => ({ deny: String(error) }),
    )
    expect([given, folder.files.has(recordOf)]).toEqual([answer, false])
  }
  await dispatch(folder.$, callFor(build), { beneath: starting(folder.$) })
  expect(folder.files.has(recordOf)).toBe(true)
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

test('where its scratch folder cannot be made, the agent starts all the same', async () => {
  const folder = await folderOf({ orders: [build] })
  const write = (path: string, text: string) =>
    path.startsWith(cache) ? Promise.reject(new Error('EACCES: failed: EACCES')) : folder.$.fs.write(path, text)
  const $ = { ...folder.$, fs: { ...folder.$.fs, write } } as unknown as EngineInterface
  expect((await dispatch($, callFor(build))).made).toHaveLength(1)
})

test('a record that another program holds after a call that started nothing is a fault', async () => {
  const folder = await folderOf({ orders: [build] })
  const remove = () => Promise.reject(new Error('EPERM: operation not permitted, unlink failed: EPERM'))
  const $ = { ...folder.$, fs: { ...folder.$.fs, remove } } as unknown as EngineInterface
  const beneath = () => Promise.resolve({ deny: 'A hook of another plugin said no.' })
  await expect(dispatch($, callFor(build), { beneath })).rejects.toThrow(
    'remove the record of an agent that did not start',
  )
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
    text: holdTexts.dispatch('S1-BUILD'),
  }
  expect(ledgerOf(folder.files)).toEqual([expect.objectContaining(entry)])
  expect(folder.files.has(recordOf)).toBe(false)
})

// The person's stop falling while a dispatch is under way

const stopSentence = 'The person has stopped the work: it waits until they go on.'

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
    expect.objectContaining({
      id: 'L-1',
      kind: 'dispatch',
      trigger: 'go-on',
      agent: 'S1-BUILD',
      text: holdTexts.dispatch('S1-BUILD'),
    }),
  ])
})

/** A planted entry that breaks, as where the stop's file cannot be read. */
const broken: DispatchHold = { name: 'planted', ask: () => Promise.reject(new Error('planted')) }

test('a hold that breaks before the spawn keeps nothing from being written, and the fault is thrown once it started', async () => {
  // An ordered dispatch, and one whose dispatch handler broke so that its spawn comes with no call in flight.
  for (const isOrdered of [true, false]) {
    const folder = await folderOf({ orders: [build] })
    const thrown: string[] = []
    const spawned = () =>
      spawn(folder.$, { holds: [broken], ...(isOrdered ? {} : { name: 'S1-BUILD' }) }).then(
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

test('a dispatch held again finds its open entry, and opens no second one', async () => {
  const folder = await folderOf({ orders: [build] })
  const limit = 'Concurrent subagent limit reached. You can run 2 subagents at once.'
  const atLimit = () => Promise.resolve({ isError: true, result: limit, text: limit } as const)
  for (let time = 0; time < 2; time += 1) {
    expect((await dispatch(folder.$, callFor(build), { holds: [stopAfter(0)] })).deny).toBe(stopSentence)
    expect((await dispatch(folder.$, callFor(build), { beneath: atLimit })).deny).toContain(
      'waits in the ledger as L-2',
    )
  }
  const opened = ledgerOf(folder.files).map((line) => {
    const { id, kind, trigger } = line as { id: string; kind: string; trigger: string }
    return [id, kind, trigger]
  })
  expect(opened).toEqual([
    ['L-1', 'dispatch', 'go-on'],
    ['L-2', 'dispatch', 'slot'],
  ])
})

test('a conversation that does not hold the folder asks the holds too, and starts nothing where one holds', async () => {
  const folder = await folderOf({
    orders: [build],
    files: sentOutBy('other', 'other'),
  })
  const { made, deny } = await dispatch(folder.$, callFor(build), { holds: [stopAfter(0)] })
  expect(made).toEqual([])
  // No ledger is this conversation's, so the answer says that nothing waits, and no entry is opened.
  expect(deny).toBe(
    'S1-BUILD did not start: it has to wait until the person goes on. Nothing waits for it in the ledger, so make the same call again then.',
  )
  expect(ledgerOf(folder.files)).toEqual([])
  // Where nothing holds, the call goes on as made, and a message starts its agent.
  expect((await dispatch(folder.$, callFor(build))).made).toHaveLength(1)
  expect((await spawn(folder.$, { resume: 'a7' })).starts).toHaveLength(1)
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

test('the person is told of a message for which Claude Code started no agent, as once its copy is gone', async () => {
  const folder = await folderOf({ files: sentOutBy(me, me) })
  await expect(spawn(folder.$, { resume: 'a7', fails: true })).rejects.toThrow('did not start')
  expect(shownIn(folder)).toEqual([holdTexts.undelivered('S1-BUILD')])
})

test('once a dispatch that waited starts, its entries close whatever their trigger, before the call answers and also where it is abandoned, and the next end names nothing', async () => {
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
  const closes: unknown[] = []
  // In the foreground, the call answers at the agent's end. The person interrupts the call as Claude Code starts the
  // agent, which aborts the call's signal and not the spawn's.
  const beneath = async (_call: ToolCallInput, interrupt: () => void): Promise<ToolCallResult> => {
    interrupt()
    await spawn(folder.$)
    closes.push(...ledgerOf(folder.files).filter((line) => (line as { event: string }).event === 'close'))
    return { result: 'started' }
  }
  const { result } = await dispatch(folder.$, callFor(build), { beneath })
  expect(result).toEqual({ result: 'started' })
  expect(readRecord(folder.files)).toMatchObject({ agentId: 'a7' })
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

test('where the look at the folder breaks at the spawn of a call, the agent keeps its record, its name is used, and one fault is recorded', { timeoutMs: loadLimit }, async ($, on) => {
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
  // Nothing answers for git here, so the call is one for an agent without a tree.
  const { result } = await $.tool.call({ tool: 'Agent', ...treeless(callFor(build)) })
  expect(result).toBe('started a7')
  expect(JSON.parse(engine.files.get(recordOf) ?? '{}')).toMatchObject({ name: 'S1-BUILD', agentId: 'a7' })
  expect(engine.files.has(`${data}/started/a7.json`)).toBe(true)
  expect(faultsIn(engine)).toHaveLength(1)
  // A second call of the name starts nothing.
  const again = await $.tool.call({ tool: 'Agent', ...callFor(build) })
  expect([again.deny, reached.length]).toEqual([expect.stringContaining('has started already') as unknown, 1])
})

test("where the handler throws before it goes on, the call goes on once as it was made, and the agent still reads its order and files its report", { timeoutMs: loadLimit }, async ($, on) => {
  // Claude Code's look at the folder by git gives no answer at the dispatch, and answers from then on.
  const looks = { count: 0 }
  const look = () => {
    looks.count += 1
    if (looks.count === 1) throw new Error('did not answer within 10000ms')
    return null
  }
  const planted = Object.fromEntries([['vcs.detect', look]])
  const { engine, reached } = await registered(on, { planted })
  on('agent.spawn', (_$, e) => ({ model: 'claude-opus-5-5', agentId: e.name === 'S1-BUILD' ? 'a7' : 'a8' }))
  on('session.redact', (_$, e) => ({ value: e.text }))
  // Claude Code itself would ask about a read in the work's folder.
  on('tool.check', (_$, e) => ({ decision: e.tool === 'Read' ? ('ask' as const) : ('allow' as const) }))
  const made = { ...callFor(build), model: 'fable', effort: 'low' } as const
  await $.tool.call({ tool: 'Agent', ...made })
  expect(reached).toEqual([expect.objectContaining(made)])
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
    checks: [],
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

// A fault at each request of an agent's loop

test("where the step's handler throws, the request goes on once, and one fault is recorded", { timeoutMs: loadLimit }, async ($, on) => {
  const engine = makeCaller({ files: { ...worked(me).files, ...sentOutBy(me, me) } })
  answerFrom(engine, on, me)
  mock.env(on, { HOME: '/home/ada' })
  mock.clock(on, { now: Date.parse(at) })
  on('agent.list', () => ({ value: [] }))
  on('agent.spawn', () => ({ model: 'claude-opus-5-5', agentId: 'a7' }))
  let steps = 0
  const done = { turnId: 't1', index: 0, answer: '', toolUses: [], stopReason: 'end_turn', usage: null } as const
  on('turn.step', async function* () {
    steps += 1
    yield* []
    return Promise.resolve(done)
  })
  // Started again by a message in this process, the agent is heard of at each request, which the state then refuses.
  const refusal = { isOn: false }
  on('state.set', { plugin: 'orchestra', key: 'lastEventAt' }, () =>
    refusal.isOn ? { deny: 'did not answer within 10000ms' } : { value: { isSet: true, version: 1 } },
  )
  await $.agent.spawn({
    tool_use_id: 'u2',
    prompt: 'Blue.',
    description: 'build of S1',
    subagentType: 'orchestra:writer',
    provider: { plugin: 'orchestra@inline', tier: 'user' },
    parentModel: 'claude-opus-5-5',
    background: true,
    fork: false,
    resume: { agentId: 'a7' },
  })
  refusal.isOn = true
  const stream = $.turn.step({ turnId: 't1', index: 0, model: 'claude-opus-5-5', messageCount: 1, agentId: 'a7' })
  expect(await stream.next()).toEqual({ done: true, value: done })
  expect(steps).toBe(1)
  expect(faultsIn(engine)).toHaveLength(1)
})
