// The start of whoever checks the work: the `Agent` call as orchestra's handler answers it. Each case that lets a call through
// counts the calls of `goOn`, and each refusal says that there was none.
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
import { type Engine as Mod, expect, test } from 'claude-code/testing'
import { briefFile, keyOf } from '../mod/core/paths.ts'
import type { Session } from '../mod/core/records.ts'
import { timeAt } from '../mod/core/time.ts'
import type { DispatchHold } from '../mod/core/types.ts'
import { answerAgentCall, answerSpawn, noteStep } from '../mod/events/dispatch.ts'
import { answerReport } from '../mod/events/end.ts'
import { dispatchRefusals, dispatchTexts, holdTexts } from '../mod/text/dispatch.ts'
import { takeoverStrings } from '../mod/text/takeover.ts'
import { findStarted } from '../mod/io/agents.ts'
import { answerFrom, at, cache, data, faultsIn, held, inProject, logged, makeCaller, me, run, shownIn, started, withGit, worked } from './caller.ts'
import { loadLimit, now, standIn } from './engine.ts'
import { makeGit } from './git.ts'

const root = '/plugin'
const shop = `${data}/shop`
const personal = `${data}/my-settings.json`

/**
 * The call that sends out whoever checks. The folder's Git holds no change of the session's, so what stands behind the
 * prompt says what to look at.
 */
const ordered = {
  subagent_type: 'general-purpose',
  name: 'CHECK',
  description: 'check of shop-1',
  prompt: `${dispatchTexts.orderLine(briefFile(shop, 'CHECK'))}\nThe till stands in src/till.ts.`,
  isolation: 'worktree',
  model: 'opus',
} as const

/** The same call for an agent that gets no copy. */
const treeless = { subagent_type: ordered.subagent_type, name: ordered.name, description: ordered.description, prompt: ordered.prompt, model: ordered.model }

interface Given {
  /** What the session's record holds besides. `null`: the folder holds no work at all. */
  readonly session?: Partial<Session> | null
  readonly hasGit?: boolean
  readonly files?: Readonly<Record<string, string>>
}

/** A folder in which this conversation works on `shop`, with what the person asked for. */
function folderOf({ session = {}, hasGit = true, files = {} }: Given = {}) {
  const work = session === null ? {} : worked(me, session).files
  const bare = makeCaller({ files: { ...work, [`${shop}/request.md`]: 'A till that adds up tea.\n', ...files } })
  const engine = hasGit ? inProject(bare) : withGit(bare, makeGit(bare.files))
  engine.state.set('heldWork', session === null ? null : 'shop')
  /** What `override` leaves. */
  const passOnce = () => engine.state.set('passOnce', 'the person agreed')
  return { ...engine, $: standIn(engine.$, { plugin: { root } }), passOnce }
}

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
  const result = await answerAgentCall($, e, { ...run, signal: call.signal, goOn }, holds)
  const made: Record<string, unknown>[] = calls.map((call) => ({ ...call }))
  return { e, result, calls, made, deny: result.deny ?? '' }
}

// The order found, and the refusals

test('the call of a check gets its order for a prompt, the model of the settings and a copy, and goes on once', async () => {
  const { $, files, state } = folderOf({ files: { [personal]: '{"agentModel":"sonnet"}' } })
  state.set('mode', 'default')
  // What orchestra never gives is not kept, a folder of Claude's choosing among it; but whether it waits.
  const given = { model: 'haiku', effort: 'low', isolation: 'remote', cwd: '/elsewhere', mode: 'plan' }
  const { result, made } = await dispatch($, { ...ordered, ...given, run_in_background: true })
  expect(result).toEqual({ result: 'started' })
  const order = files.get(briefFile(shop, 'CHECK')) ?? ''
  expect(made).toEqual([
    {
      tool: 'Agent',
      tool_use_id: 'u1',
      subagent_type: 'general-purpose',
      name: 'CHECK',
      description: 'check of shop-1',
      run_in_background: true,
      prompt: order,
      model: 'sonnet',
      effort: 'high',
      isolation: 'worktree',
    },
  ])
  expect(order).toContain('The till stands in src/till.ts.')
})

test('in auto and plan mode the call goes on untouched, and one that orchestra would not give now is refused naming each field', async () => {
  const free = { description: 'The till', run_in_background: true, requestMeta: {}, consent: {} }
  const cases: readonly (readonly [fields: Record<string, unknown>, agentModel: string, refusal: string | null])[] = [
    [{ ...ordered, ...free }, 'opus', null],
    [{ ...ordered, model: 'sonnet' }, 'sonnet', null],
    // As where the person changed agentModel after orchestra gave the call.
    [ordered, 'sonnet', '"model" as "sonnet"'],
    [{ ...ordered, model: undefined }, 'opus', '"model" as "opus"'],
    [{ ...ordered, prompt: 'Check the till.' }, 'opus', `"prompt" as ${JSON.stringify(dispatchTexts.orderLine(briefFile(shop, 'CHECK')))}`],
    [{ ...treeless, cwd: '/elsewhere' }, 'opus', '"isolation" as "worktree" and no "cwd"'],
  ]
  for (const mode of ['auto', 'plan']) {
    for (const [fields, agentModel, refusal] of cases) {
      const files = { [personal]: JSON.stringify({ agentModel }) }
      const folder = folderOf({ files })
      folder.state.set('mode', mode)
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
  }
})

test('where Git stopped answering since the call was given, no agent goes into the folder of the person', async () => {
  const dubious = "fatal: detected dubious ownership in repository at '/shop'"
  const refusing = () => Promise.resolve({ exitCode: 128, stdout: '', stderr: dubious })
  // The made-up caller has no git until it is given one.
  const { run: missing } = makeCaller().$.process
  for (const mode of ['default', 'auto']) {
    for (const [run, sentence] of [
      [refusing, dispatchRefusals.gitUnreadable(dubious)],
      [missing, dispatchRefusals.gitMissing],
    ] as const) {
      const folder = folderOf()
      folder.state.set('mode', mode)
      const $ = standIn(folder.$, { process: { run } })
      const { made, deny } = await dispatch($, ordered)
      expect([mode, made]).toEqual([mode, []])
      expect(deny).toContain(sentence)
      expect(folder.files.has(recordOf)).toBe(false)
    }
  }
})

/** The record of CHECK, and one of an agent that has ended. */
const recordOf = `${shop}/agents/CHECK.json`
const ended = JSON.stringify({ name: 'CHECK', session: 'shop-1', state: 'ended', report: null })

test('a call that names the order of a check and is not made as one is refused, and override passes it as made', async () => {
  // One of another type could read an order that is not its own, and one without a name would check unknown to orchestra.
  const nameless = { ...ordered, name: undefined }
  for (const fields of [nameless, { ...ordered, name: '../briefs/CHECK' }, { ...ordered, subagent_type: 'Explore' }]) {
    const folder = folderOf()
    const refused = await dispatch(folder.$, fields)
    expect(refused.made).toEqual([])
    expect(refused.deny).toContain(dispatchRefusals.noCheck)
    expect(refused.deny).toContain('call "override"')
    folder.passOnce()
    const passed = await dispatch(folder.$, fields)
    expect([passed.result, passed.made]).toEqual([{ result: 'started' }, [{ tool: 'Agent', tool_use_id: 'u1', ...fields }]])
    expect(logged(folder)).toEqual(['refused', 'overridden'])
    expect(folder.files.has(recordOf)).toBe(false)
    expect(folder.state.get('passOnce')).toBeNull()
  }
})

test('an agent that checks nothing goes on as made, with nothing noted of it', async () => {
  const folder = folderOf()
  const fields = { subagent_type: 'Explore', name: 'CHECK', prompt: 'Where is the till?' }
  const { made } = await dispatch(folder.$, fields)
  expect(made).toEqual([{ tool: 'Agent', tool_use_id: 'u1', ...fields }])
  expect([folder.files.has(recordOf), folder.files.has(briefFile(shop, 'CHECK'))]).toEqual([false, false])
})

test('override does not pass a name that has started, nor one whose record cannot be read', async () => {
  for (const record of [ended, '{']) {
    const folder = folderOf()
    folder.files.set(recordOf, record)
    folder.passOnce()
    const { made, deny } = await dispatch(folder.$, ordered)
    expect([record, made]).toEqual([record, []])
    expect(deny).toContain(dispatchRefusals.started('CHECK'))
    expect(deny).not.toContain('override')
    expect(logged(folder)).toEqual(['refused'])
    // A refusal that stands uses the pass up.
    expect(folder.state.get('passOnce')).toBeNull()
  }
})

// The record

/**
 * The spawn of the `Agent` call `u1`, or of a message to the agent `resume`, through the handler.
 */
async function spawn(
  $: EngineInterface,
  {
    resume,
    holds = [],
    agentId = 'a7',
    name,
    fails = false,
    live,
  }: {
    resume?: string
    holds?: readonly DispatchHold[]
    agentId?: string
    name?: string
    fails?: boolean
    /** What the agent does once it has started, beside the spawn's writes. */
    live?: () => Promise<void>
  } = {},
) {
  const e = {
    tool_use_id: 'u1',
    prompt: 'Go on.',
    description: 'check of shop-1',
    subagentType: 'general-purpose',
    provider: { plugin: 'orchestra@inline', tier: 'user' },
    parentModel: 'claude-opus-5-5',
    background: true,
    fork: false,
    ...(name === undefined ? {} : { name }),
    ...(resume === undefined ? {} : { resume: { agentId: resume } }),
  } as AgentSpawnInput
  const starts: AgentSpawnInput[] = []
  let life: Promise<void> | undefined
  const goOn = (input: AgentSpawnInput): Promise<AgentSpawnResult> => {
    starts.push(input)
    if (fails) return Promise.reject(new Error('did not start'))
    // Its first request comes behind the spawn's answer.
    life = live === undefined ? undefined : turns(20).then(live)
    return Promise.resolve({ model: 'claude-opus-5-5', agentId })
  }
  const result = await answerSpawn($, e, { ...run, goOn }, holds)
  await life
  return { result, starts }
}

/** One request of the agent's loop through the handler. */
const step = ($: EngineInterface, agentId: string, effort?: TurnStepInput['effort']) =>
  noteStep(
    $,
    { turnId: 't1', index: 0, model: 'claude-opus-5-5', messageCount: 1, agentId, ...(effort ? { effort } : {}) },
    run,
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
  const folder = folderOf()
  const seen: unknown[] = []
  const scratch = `${cache}/shop/shop-1/scratch/CHECK`
  const beneath = async (): Promise<ToolCallResult> => {
    // Its scratch folder stands empty before it starts.
    seen.push(await folder.$.fs.list(scratch), readRecord(folder.files))
    return starting(folder.$)()
  }
  const { made } = await dispatch(folder.$, ordered, { beneath })
  expect(made).toHaveLength(1)
  expect(seen).toEqual([
    [],
    {
      name: 'CHECK',
      session: 'shop-1',
      state: 'dispatched',
      report: null,
      agentId: null,
      tree: null,
      branch: null,
      rounds: 1,
      dispatchedAt: timeAt(now),
      lastEventAt: null,
      errand: { where: 'The till stands in src/till.ts.', harm: null, asks: null, further: null, succeeds: null },
      reads: null,
    },
  ])
  const tree = '/shop/.claude/worktrees/agent-a7'
  expect(readRecord(folder.files)).toMatchObject({
    state: 'dispatched',
    agentId: 'a7',
    model: 'claude-opus-5-5',
    tree,
    branch: 'worktree-agent-a7',
    lastEventAt: timeAt(now),
  })
  const index = { work: 'shop', name: 'CHECK', session: 'shop-1', conversation: me }
  expect(await findStarted(folder.$, 'a7')).toEqual({ kind: 'found', value: index })
  // Its first step says it runs, at the effort the request carries. A later one writes no file, and when the agent was
  // last heard of stands in the state alone, for the next write of the record.
  await step(folder.$, 'a7', 'high')
  expect(readRecord(folder.files)).toMatchObject({ state: 'running', effort: 'high', lastEventAt: timeAt(now) })
  await folder.$.clock.sleep(60_000)
  const written = [...folder.files]
  await step(folder.$, 'a7', 'low')
  expect([...folder.files]).toEqual(written)
  expect(folder.state.get('lastEventAt#a7')).toBe(timeAt(Date.UTC(2026, 0, 2, 3, 5, 5)))
  // A loop that is no agent's of orchestra's leaves every record as it is.
  const before = [...folder.files]
  await step(folder.$, 'a9', 'low')
  expect([...folder.files]).toEqual(before)
})

test("the spawn writes the agent's index and its record's id before anything that can fail", async () => {
  const folder = folderOf()
  const set = (ref: { key: string }, value: unknown) =>
    ref.key === 'lastEventAt' ? Promise.reject(new Error('planted')) : folder.$.state.set(ref as never, value as never)
  const $ = standIn(folder.$, { state: { set } })
  const broke = await dispatch($, ordered, { beneath: starting($) }).then(
    () => 'went on',
    (error: unknown) => String(error),
  )
  expect(broke).toBe('Error: planted')
  expect(await findStarted(folder.$, 'a7')).toMatchObject({
    kind: 'found',
    value: { name: 'CHECK' },
  })
  // Its record holds its id, so nothing takes the agent for one that never started.
  expect(readRecord(folder.files)).toMatchObject({ agentId: 'a7', model: 'claude-opus-5-5' })
})

test('in a linked worktree the record names the tree under the main checkout, where Claude Code makes it', async () => {
  const folder = folderOf({ files: { '/main/a.txt': '' } })
  const checkout = {
    vcs: 'git',
    root: '/shop',
    mainRoot: '/main',
    revision: '0a1b2c3',
    branch: 'shop-1',
    defaultBranch: 'main',
    remote: null,
  }
  const $ = standIn(folder.$, { vcs: { detect: () => Promise.resolve(checkout) } })
  await dispatch($, ordered, { beneath: starting($) })
  const tree = '/main/.claude/worktrees/agent-a7'
  expect(readRecord(folder.files)).toMatchObject({ tree })
})

test('where the call does not start the agent, however it ends, its record goes, so that its name is free again', async () => {
  const folder = folderOf()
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
    const given = await dispatch(folder.$, ordered, { beneath }).then(
      ({ result }) => result,
      (error: unknown) => ({ deny: String(error) }),
    )
    expect([given, folder.files.has(recordOf)]).toEqual([answer, false])
  }
  await dispatch(folder.$, ordered, { beneath: starting(folder.$) })
  expect(folder.files.has(recordOf)).toBe(true)
})

test('where the record cannot be made, nothing starts, and the answer says so and that the call may be made again', async () => {
  const folder = folderOf()
  folder.holdFile(recordOf, 'EPERM', Infinity)
  const { made, deny } = await dispatch(folder.$, ordered)
  expect(made).toEqual([])
  expect(deny).toStartWith('CHECK did not start, since orchestra could not write its record. ')
  expect(deny).toContain(recordOf)
  expect(deny).toEndWith(' The Agent call may be made again.')
})

test('where its scratch folder cannot be made, the agent starts all the same', async () => {
  const folder = folderOf()
  const write = (path: string, text: string) =>
    path.startsWith(cache) ? Promise.reject(new Error('EACCES: failed: EACCES')) : folder.$.fs.write(path, text)
  const $ = standIn(folder.$, { fs: { write } })
  expect((await dispatch($, ordered)).made).toHaveLength(1)
})

test('a record that another program holds after a call that started nothing is a fault', async () => {
  const folder = folderOf()
  const remove = () => Promise.reject(new Error('EPERM: operation not permitted, unlink failed: EPERM'))
  const $ = standIn(folder.$, { fs: { remove } })
  const beneath = () => Promise.resolve({ deny: 'A hook of another plugin said no.' })
  await expect(dispatch($, ordered, { beneath })).rejects.toThrow(
    'remove the record of an agent that did not start',
  )
})

/** Lets other work run for this many turns of the queue of promises. */
async function turns(count: number): Promise<void> {
  for (let turn = 0; turn < count; turn += 1) await Promise.resolve()
}

test("the call answers only once the spawn's writes are done, so that the record holds the agent's id", async () => {
  const folder = folderOf()
  // The index is written slowly, as where the disk is busy, and Claude Code answers the call once the agent has started.
  const write = async (path: string, text: string): Promise<void> => {
    if (path.includes('/started/')) await turns(200)
    return folder.$.fs.write(path, text)
  }
  const $ = standIn(folder.$, { fs: { write } })
  const beneath = async (): Promise<ToolCallResult> => {
    const writes = spawn($)
    // The spawn has gone on and taken the call: its writes go on while Claude Code answers.
    await turns(20)
    void writes.catch(() => undefined)
    return { result: 'started' }
  }
  const { result } = await dispatch($, ordered, { beneath })
  expect(result).toEqual({ result: 'started' })
  expect(readRecord(folder.files)).toMatchObject({ agentId: 'a7' })
})

/** The end of the agent with this answer through the handler. */
async function end($: EngineInterface, agentId: string, status: AgentReportInput['status'], text: string): Promise<void> {
  const provider = { plugin: 'orchestra@inline', tier: 'user' } as const
  const goOn = (input: AgentReportInput) => Promise.resolve({ text: input.text })
  await answerReport($, { agentId, subagentType: 'general-purpose', status, provider, text }, { ...run, goOn })
}

/** The folder in which a start is written down slowly, and the agent of this id, which answers at its first request. */
function quickAgent(agentId: string, files: Readonly<Record<string, string>> = {}) {
  const folder = folderOf({ files })
  const rename = async (from: string, to: string): Promise<void> => {
    // The handlers wait for such a digest themselves, which no number of turns outlasts.
    if ([recordOf, `${data}/started/${agentId}.json`].includes(to)) for (let wait = 0; wait < 50; wait += 1) await keyOf(to)
    return folder.$.fs.rename(from, to)
  }
  const $ = standIn(folder.$, { fs: { rename } })
  const live = async (): Promise<void> => {
    await step($, agentId, 'high')
    await end($, agentId, 'completed', 'The till adds up.')
  }
  const answers = () => [...folder.files.keys()].filter((path) => /\/reports\/.*\.json$/.test(path))
  return { ...folder, $, live, answers }
}

test("an agent's first answer comes once its record is whole, however slowly that is written", async () => {
  // No other case starts an agent of this id, since what the handlers remember of one outlasts the case.
  const agentId = 'a8'
  const { $, files, live, answers } = quickAgent(agentId)
  const beneath = async (): Promise<ToolCallResult> => {
    await spawn($, { agentId, live })
    return { result: 'started' }
  }
  await dispatch($, ordered, { beneath })
  expect(readRecord(files)).toMatchObject({ state: 'reported', agentId, effort: 'high', rounds: 1 })
  expect(answers()).toEqual([`${shop}/reports/CHECK.1.json`])
})

test('the answer to a message is filed in a round of its own, however slowly that round is written down', async () => {
  const first = `${shop}/reports/CHECK.1.json`
  const answered = { name: 'CHECK', round: 1, at, unstructured: 'No.' }
  const { $, files, live, answers } = quickAgent('a7', { ...sentOutBy(me, me), [first]: JSON.stringify(answered) })
  await spawn($, { resume: 'a7', live })
  expect(readRecord(files)).toMatchObject({ state: 'reported', rounds: 2 })
  expect(answers()).toEqual([first, `${shop}/reports/CHECK.2.json`])
  expect(JSON.parse(files.get(first) ?? '')).toEqual(answered)
})

test('an agent stopped before its first request ends as stopped, however slowly its start is written down', async () => {
  const agentId = 'a9'
  const { $, files } = quickAgent(agentId)
  const live = () => end($, agentId, 'stopped', '')
  const beneath = async (): Promise<ToolCallResult> => {
    await spawn($, { agentId, live })
    return { result: 'started' }
  }
  await dispatch($, ordered, { beneath })
  expect(readRecord(files)).toMatchObject({ state: 'stopped', agentId, rounds: 1 })

  // The answer to the start before is none to the message.
  files.set(`${shop}/reports/CHECK.1.json`, JSON.stringify({ name: 'CHECK', round: 1, at, unstructured: 'No.' }))
  await spawn($, { resume: agentId, agentId, live })
  expect(readRecord(files)).toMatchObject({ state: 'stopped', report: null, rounds: 2 })
})

test("a dispatch Claude Code's limit keeps back waits in the ledger under slot, and its answer says so", async () => {
  const folder = folderOf()
  const limit =
    'Concurrent subagent limit reached. You can run 2 subagents at once. Do not retry. If the user wants more concurrent subagents, ask them to increase CLAUDE_CODE_MAX_CONCURRENT_SUBAGENTS.'
  const { made, deny } = await dispatch(folder.$, ordered, {
    beneath: () => Promise.resolve({ isError: true, result: limit, text: limit }),
  })
  expect(made).toHaveLength(1)
  expect(deny).toContain('the dispatch of CHECK waits in the ledger as L-1')
  expect(deny).toContain('Orchestra names it once an agent ends')
  const entry = {
    id: 'L-1',
    event: 'open',
    kind: 'dispatch',
    trigger: 'slot',
    agent: 'CHECK',
    holder: 'coordinator',
    text: holdTexts.dispatch('CHECK'),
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
  const folder = folderOf()
  const holds = [stopAfter(1)]
  const { result } = await dispatch(folder.$, ordered, { holds, beneath: startingUnder(folder.$, holds) })
  expect(result).toEqual({ isError: true, result: stopSentence, text: stopSentence })
  expect(folder.files.has(recordOf)).toBe(false)
  expect(folder.files.has(`${data}/started/a7.json`)).toBe(false)
  expect(ledgerOf(folder.files)).toEqual([
    expect.objectContaining({
      id: 'L-1',
      kind: 'dispatch',
      trigger: 'go-on',
      agent: 'CHECK',
      text: holdTexts.dispatch('CHECK'),
    }),
  ])
})

/** A planted entry that breaks, as where the stop's file cannot be read. */
const broken: DispatchHold = { ask: () => Promise.reject(new Error('planted')) }

test('a hold that breaks before the spawn keeps nothing from being written, and the fault is thrown once it started', async () => {
  const folder = folderOf()
  const thrown: string[] = []
  const beneath = async (): Promise<ToolCallResult> => {
    await spawn(folder.$, { holds: [broken] }).catch((error: unknown) => thrown.push(String(error)))
    return { result: 'started' }
  }
  expect((await dispatch(folder.$, ordered, { beneath })).result).toEqual({ result: 'started' })
  expect(thrown).toEqual(['Error: planted'])
  expect(readRecord(folder.files)).toMatchObject({ agentId: 'a7' })
  expect(folder.files.has(`${data}/started/a7.json`)).toBe(true)
})

test('a dispatch held again finds its open entry, and opens no second one', async () => {
  const folder = folderOf()
  const limit = 'Concurrent subagent limit reached. You can run 2 subagents at once.'
  const atLimit = () => Promise.resolve({ isError: true, result: limit, text: limit } as const)
  for (let time = 0; time < 2; time += 1) {
    expect((await dispatch(folder.$, ordered, { holds: [stopAfter(0)] })).deny).toBe(stopSentence)
    expect((await dispatch(folder.$, ordered, { beneath: atLimit })).deny).toContain(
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

test("outside a session the call is the person's own and goes on as made", async () => {
  for (const session of [null, { end: at }]) {
    const folder = folderOf({ session })
    const { e, calls } = await dispatch(folder.$, ordered, { holds: [stopAfter(0)] })
    expect(calls).toHaveLength(1)
    expect(calls[0]).toBe(e)
    expect(folder.files.has(recordOf)).toBe(false)
  }
})

/** The folder's file naming `holder`, with the index and the record of CHECK as `a7`, which `by` sent out. */
const sentOutBy = (holder: string, by: string): Record<string, string> => ({
  [held]: JSON.stringify({ conversation: holder, title: null, work: 'shop' }),
  [`${data}/started/a7.json`]: JSON.stringify({
    work: 'shop',
    name: 'CHECK',
    session: 'shop-1',
    conversation: by,
    dispatchedAt: at,
  }),
  [recordOf]: JSON.stringify({ name: 'CHECK', session: 'shop-1', state: 'reported', report: null, agentId: 'a7' }),
})

test('a conversation that lost the folder starts no agent, by a call or by a message', async () => {
  const folder = folderOf({ files: sentOutBy('other', me) })
  const called = await dispatch(folder.$, ordered)
  expect([called.made, called.deny]).toEqual([[], takeoverStrings.noAgent])
  const messaged = await spawn(folder.$, { resume: 'a7' })
  expect([messaged.starts, messaged.result]).toEqual([[], { deny: takeoverStrings.noAgent }])
})

test('the person is told of a message for which Claude Code started no agent, as once its copy is gone', async () => {
  const folder = folderOf({ files: sentOutBy(me, me) })
  await expect(spawn(folder.$, { resume: 'a7', fails: true })).rejects.toThrow('did not start')
  expect(shownIn(folder)).toEqual([holdTexts.undelivered('CHECK')])
})

test('once a dispatch that waited starts, its entries close whatever their trigger, before the call answers and also where it is abandoned, and the next end names nothing', async () => {
  const opened = (id: string, fields: object) =>
    JSON.stringify({ id, at, event: 'open', holder: 'coordinator', text: 'Waits.', ...fields })
  const lines = [
    opened('L-1', { kind: 'dispatch', trigger: 'slot', agent: 'CHECK' }),
    opened('L-2', { kind: 'dispatch', trigger: 'go-on', agent: 'CHECK' }),
    opened('L-3', { kind: 'question', agent: 'CHECK-3' }),
    opened('L-4', { kind: 'dispatch', trigger: 'go-on', agent: 'CHECK-3' }),
    opened('L-5', { kind: 'question', agent: 'CHECK' }),
  ]
  const folder = folderOf({ files: { [`${shop}/ledger/0001.jsonl`]: `${lines.join('\n')}\n` } })
  const closes: unknown[] = []
  // In the foreground, the call answers at the agent's end. The person interrupts the call as Claude Code starts the
  // agent, which aborts the call's signal and not the spawn's.
  const beneath = async (_call: ToolCallInput, interrupt: () => void): Promise<ToolCallResult> => {
    interrupt()
    await spawn(folder.$)
    closes.push(...ledgerOf(folder.files).filter((line) => (line as { event: string }).event === 'close'))
    return { result: 'started' }
  }
  const { result } = await dispatch(folder.$, ordered, { beneath })
  expect(result).toEqual({ result: 'started' })
  expect(readRecord(folder.files)).toMatchObject({ agentId: 'a7' })
  const evidence = `The agent CHECK started at ${timeAt(now)}.`
  // Another agent's entries, and a question, stay open.
  expect(closes).toEqual(['L-1', 'L-2'].map((id) => ({ id, at: timeAt(now), event: 'close', how: 'started', evidence })))
  // The agent ends, and no dispatch waits for a free place any more.
  const submitted: string[] = []
  const submit = ({ text }: { text: string }) => (submitted.push(text), Promise.resolve({ text }))
  const $ = standIn(folder.$, { prompt: { submit } })
  await end($, 'a7', 'stopped', '')
  expect(submitted).toEqual([])
  expect(readRecord(folder.files)).toMatchObject({ state: 'stopped' })
})

// Through the registered mod, as Claude Code answers

/** A folder in which this conversation works on `shop`, answered as Claude Code would. */
async function registered(
  $: Mod,
  on: On,
  {
    answer = () => ({ result: 'started' }),
    detect = () => Promise.resolve(null),
  }: {
    answer?: (e: ToolCallInput) => ToolCallResult | Promise<ToolCallResult>
    /** Claude Code's look at the folder by git. */
    detect?: () => Promise<null>
  } = {},
) {
  const engine = makeCaller({ files: { ...worked(me).files, [`${shop}/request.md`]: 'A till that adds up tea.\n' } })
  answerFrom({ $: standIn(engine.$, { vcs: { detect } }) }, on)
  /** Each `Agent` call that reached Claude Code beneath the mod. */
  const reached: Record<string, unknown>[] = []
  on('tool.call', { tool: 'Agent' }, (_$, e) => {
    reached.push({ ...e })
    return answer(e)
  })
  // The start of the conversation notes the work that it holds.
  await $.session.start(started)
  return { engine, reached }
}

/**
 * Makes the folder's file unreadable and Claude Code's state refuse its next read, once `breakOnce` is called: the look
 * at whether another conversation took the folder then throws, as where the file is half written and the state does not
 * answer in time. The file is whole again as the state refuses.
 */
function breakTheLook(on: On, folder: { readonly files: Map<string, string> }) {
  const once = { isOn: false, file: '' }
  on('state.get', { plugin: 'orchestra', key: 'heldWork' }, (_$, e, next) => {
    if (!once.isOn) return next(e)
    once.isOn = false
    folder.files.set(held, once.file)
    return { deny: 'did not answer within 10000ms' }
  })
  return () => {
    once.isOn = true
    once.file = folder.files.get(held) ?? ''
    folder.files.set(held, '{')
  }
}

test('where the look at the folder breaks at the spawn of a call, the agent keeps its record, its name is used, and one fault is recorded', { timeoutMs: loadLimit }, async ($, on) => {
  const breaking: { breakOnce?: () => void } = {}
  const files: { files: Map<string, string> } = { files: new Map() }
  const breakOnce = breakTheLook(on, files)
  on('agent.spawn', () => ({ model: 'claude-opus-5-5', agentId: 'a7' }))
  const { engine, reached } = await registered($, on, {
    answer: async (e) => {
      breaking.breakOnce?.()
      const started = await $.agent.spawn({
        tool_use_id: e.tool_use_id,
        prompt: String((e as { readonly prompt?: unknown }).prompt),
        description: 'check of shop-1',
        subagentType: 'general-purpose',
        name: 'CHECK',
        provider: { plugin: 'orchestra@inline', tier: 'user' },
        parentModel: 'claude-opus-5-5',
        background: true,
        fork: false,
      })
      return { result: `started ${String(started.agentId)}` }
    },
  })
  files.files = engine.files
  breaking.breakOnce = breakOnce
  // Nothing answers for git here, so the call is one for an agent without a tree.
  const { result } = await $.tool.call({ tool: 'Agent', ...treeless })
  expect(result).toBe('started a7')
  expect(JSON.parse(engine.files.get(recordOf) ?? '{}')).toMatchObject({ name: 'CHECK', agentId: 'a7' })
  expect(engine.files.has(`${data}/started/a7.json`)).toBe(true)
  expect(faultsIn(engine)).toHaveLength(1)
  // A second call of the name starts nothing.
  const again = await $.tool.call({ tool: 'Agent', ...ordered })
  expect([again.deny, reached.length]).toEqual([expect.stringContaining('has started already') as unknown, 1])
})

test('where the handler throws before it goes on, the call goes on once as it was made, and one fault is recorded', { timeoutMs: loadLimit }, async ($, on) => {
  const looks = { isBroken: false }
  const detect = () => {
    if (!looks.isBroken) return Promise.resolve(null)
    looks.isBroken = false
    return Promise.reject(new Error('did not answer within 10000ms'))
  }
  const { engine, reached } = await registered($, on, { detect })
  looks.isBroken = true
  await $.tool.call({ tool: 'Agent', ...ordered })
  expect(reached).toEqual([expect.objectContaining(ordered)])
  expect(faultsIn(engine)).toHaveLength(1)
})

// A fault at each request of an agent's loop

test("where the step's handler throws, the request goes on once, and one fault is recorded", { timeoutMs: loadLimit }, async ($, on) => {
  const engine = makeCaller({ files: { ...worked(me).files, ...sentOutBy(me, me) } })
  answerFrom(engine, on)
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
    description: 'check of shop-1',
    subagentType: 'general-purpose',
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
