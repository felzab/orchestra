// What the registered mod does where nothing of its own breaks. The cases of orchestra's own events go red where
// mod/index.ts leaves one of their handlers out. That of an agent's hooks goes red where one of them does not pass its
// event on as it came, starts an agent twice, or records a fault; it stays green with the hooks left out, since nothing
// then stands between. That of a failure beneath goes red where the mod records it or runs what failed a second time.
import type { AgentInfo, EngineInterface, On } from 'claude-code'
import { type Engine, expect, mock, test } from 'claude-code/testing'
import { answerFrom, data, faultsIn, held, logged, makeCaller, me, recorded, worked } from './caller.ts'

const now = Date.UTC(2026, 0, 2, 3, 4, 5)

test('an agent starts, works, asks, is checked and ends through the mod as Claude Code answers', async ($, on) => {
  const engine = makeCaller()
  answerFrom(engine, on, me)
  mock.env(on, { HOME: '/home/ada' })
  mock.clock(on, { now })
  const provider = { plugin: 'orchestra@inline', tier: 'user' } as const
  const step = { turnId: 't1', index: 0, answer: '', toolUses: [], stopReason: 'end_turn', usage: null } as const
  let starts = 0
  on('tool.call', { tool: 'Agent' }, () => {
    starts += 1
    return { result: 'started' }
  })
  on('tool.call', { tool: 'SendMessage' }, () => ({ result: 'queued' }))
  on('agent.spawn', () => ({ model: 'claude-opus-5-5', agentId: 'a1' }))
  // The response beneath has no chunk.
  on('turn.step', async function* () {
    yield* []
    return Promise.resolve(step)
  })
  on('agent.report', () => ({ text: 'beneath' }))
  // Claude Code checks the two calls too, beneath the mod's `tool.call`.
  on('tool.check', (_$, e) => ({ decision: e.tool === 'Read' ? ('ask' as const) : ('allow' as const) }))
  // The agent is orchestra's, and its read lies in none of the places the mod allows.
  const listed = { id: 'a1', type: 'orchestra:writer', name: 'S7-BUILD', status: 'running', kind: 'local_agent' }
  on('agent.list', () => ({ value: [listed as AgentInfo] }))

  const agent = await $.tool.call({ tool: 'Agent', description: 'Build', prompt: 'Read the order.' })
  const sent = await $.tool.call({ tool: 'SendMessage', to: 'main', message: 'Done?' })
  const spawned = await $.agent.spawn({
    tool_use_id: 'u1',
    prompt: 'Read the order.',
    description: 'Build',
    subagentType: 'orchestra:writer',
    provider,
    parentModel: 'claude-opus-5-5',
    background: true,
    fork: false,
  })
  const stream = $.turn.step({ turnId: 't1', index: 0, model: 'claude-opus-5-5', messageCount: 1, agentId: 'a1' })
  const last = await stream.next()
  expect(last).toEqual({ done: true, value: step })
  const reported = await $.agent.report({
    agentId: 'a1',
    subagentType: 'orchestra:writer',
    provider,
    status: 'completed',
    text: 'done',
  })
  const checked = await $.tool.check({ tool: 'Read', input: { file_path: '/shop/a.txt' }, agentId: 'a1' })

  expect([agent.result, sent.result, starts]).toEqual(['started', 'queued', 1])
  expect(spawned).toMatchObject({ model: 'claude-opus-5-5', agentId: 'a1' })
  expect([reported.text, checked.decision]).toEqual(['beneath', 'ask'])
  expect(faultsIn(engine)).toEqual([])
})

test("what breaks beneath an agent's hooks is Claude Code's own: it is run once and is no fault", async ($, on) => {
  const engine = makeCaller()
  answerFrom(engine, on, me)
  mock.env(on, { HOME: '/home/ada' })
  mock.clock(on, { now })
  const runs = { agent: 0, step: 0 }
  on('tool.check', () => ({ decision: 'allow' as const }))
  on('tool.call', { tool: 'Agent' }, () => {
    runs.agent += 1
    return Promise.reject(new Error('the call broke beneath'))
  })
  on('turn.step', async function* () {
    runs.step += 1
    yield { kind: 'text' as const, index: 0, text: 'half' }
    return Promise.reject(new Error('the stream broke beneath'))
  })

  const call = $.tool.call({ tool: 'Agent', description: 'Build', prompt: 'Read the order.' })
  const isCallFailed = await call.then(
    () => false,
    () => true,
  )
  const chunks: unknown[] = []
  const stream = $.turn.step({ turnId: 't1', index: 0, model: 'claude-opus-5-5', messageCount: 1, agentId: 'a1' })
  const isStreamFailed = await (async () => {
    for await (const chunk of stream) chunks.push(chunk)
    return false
  })().catch(() => true)

  expect([isCallFailed, isStreamFailed, runs]).toEqual([true, true, { agent: 1, step: 1 }])
  expect(chunks).toEqual([{ kind: 'text', index: 0, text: 'half' }])
  expect(faultsIn(engine)).toEqual([])
})

test("what breaks beneath each other hook that goes on is Claude Code's own too: it is run once and is no fault", async ($, on) => {
  const engine = makeCaller()
  // Claude Code's own start of a session is this test's, below.
  const others = ((event: string, ...rest: unknown[]) =>
    event === 'session.start' ? undefined : (on as (...all: unknown[]) => unknown)(event, ...rest)) as On
  answerFrom(engine, others, me)
  mock.env(on, { HOME: '/home/ada' })
  mock.clock(on, { now })
  on('agent.list', () => ({ value: [] }))
  on('tool.register', () => ({ deny: 'it is only listed' }))
  const runs: Record<string, number> = {}
  const broken = (event: string) => () => {
    runs[event] = (runs[event] ?? 0) + 1
    return Promise.reject(new Error(`${event} broke beneath`))
  }
  on('session.start', broken('session.start'))
  on('tool.call', { tool: 'SendMessage' }, broken('SendMessage'))
  on('agent.spawn', broken('agent.spawn'))
  on('agent.report', broken('agent.report'))
  // Claude Code checks the call of SendMessage too, which goes through.
  on('tool.check', (_$, e) => (e.tool === 'Read' ? broken('tool.check')() : { decision: 'allow' as const }))
  const provider = { plugin: 'orchestra@inline', tier: 'user' } as const
  const isFailed = (call: Promise<unknown>) =>
    call.then(
      () => false,
      () => true,
    )

  const failed = [
    await isFailed($.session.start({ cwd: '/shop', surface: null, isInteractive: true })),
    await isFailed($.tool.call({ tool: 'SendMessage', to: 'main', message: 'Done?' })),
    await isFailed(
      $.agent.spawn({
        tool_use_id: 'u1',
        prompt: 'Read the order.',
        description: 'Build',
        subagentType: 'orchestra:writer',
        provider,
        parentModel: 'claude-opus-5-5',
        background: true,
        fork: false,
      }),
    ),
    await isFailed(
      $.agent.report({ agentId: 'a1', subagentType: 'orchestra:writer', provider, status: 'completed', text: 'done' }),
    ),
    await isFailed($.tool.check({ tool: 'Read', input: { file_path: '/shop/a.txt' }, agentId: 'a1' })),
  ]
  expect(failed).toEqual([true, true, true, true, true])
  const once = { 'session.start': 1, SendMessage: 1, 'agent.spawn': 1, 'agent.report': 1, 'tool.check': 1 }
  expect(runs).toEqual(once)
  expect(faultsIn(engine)).toEqual([])
})

/**
 * One event that orchestra stands between: what lies beneath it, how it is raised and what it answers. `settings.read` is
 * none of them, since the test kit raises it nowhere: its function has a test in tests/settings.test.ts.
 */
interface Passing {
  readonly event: string
  readonly beneath: (on: On, note: () => void) => void
  readonly raise: ($: Engine) => Promise<unknown>
  readonly answer: unknown
  /**
   * How often orchestra looks at Claude Code's list on whose agent it is: at a tool's call once before it runs, once more
   * for the fence over a change, and once at its verdict. A tool that mod/index.ts leaves out of a hook goes red by this
   * count alone.
   */
  readonly looks: number
  /** Whether it is raised in a chat without a work, since in a live session orchestra's own answer is another. */
  readonly isPlain?: true
}

const made = { path: '/trees/one', vcs: 'git', branch: 'worktree-agent-a1' }
const isolated = { name: 'agent-a1', from: '/shop', for: 'agent', agentId: 'a1', base: 'fresh' } as const
/** The tree of the agent `a1`, outside which its changes are refused. */
const ownTree = '/shop/.claude/worktrees/agent-a1'
const passing: readonly Passing[] = [
  {
    event: 'vcs.isolate',
    beneath: (on, note) =>
      on('vcs.isolate', () => {
        note()
        return made
      }),
    raise: ($) => $.vcs.isolate(isolated),
    answer: made,
    looks: 0,
    isPlain: true,
  },
  {
    event: 'vcs.release',
    beneath: (on, note) =>
      on('vcs.release', () => {
        note()
        return { isReleased: true as const }
      }),
    raise: ($) =>
      $.vcs.release({ ...made, name: 'agent-a1', agentId: 'a1', isDiscard: false, reason: 'the subagent ended' }),
    answer: { isReleased: true },
    looks: 0,
    isPlain: true,
  },
  ...[
    { tool: 'Bash', command: 'git status' },
    { tool: 'PowerShell', command: 'git status' },
    { tool: 'Edit', file_path: `${ownTree}/a.txt`, old_string: 'a', new_string: 'b' },
    { tool: 'Write', file_path: `${ownTree}/a.txt`, content: 'b' },
    { tool: 'NotebookEdit', notebook_path: `${ownTree}/a.ipynb`, new_source: 'b' },
    { tool: 'Read', file_path: '/shop/a.txt' },
    { tool: 'Grep', pattern: 'till', path: '/shop' },
  ].map((call) => ({
    event: `tool.call of ${call.tool}`,
    beneath: (on: On, note: () => void) =>
      on('tool.call', { tool: /^(Bash|PowerShell|Edit|Write|NotebookEdit|Read|Grep)$/ }, () => {
        note()
        return { result: 'done' }
      }),
    raise: async ($: Engine) =>
      (await $.tool.call({ ...call, agentId: 'a1' } as unknown as Parameters<Engine['tool']['call']>[0])).result,
    answer: 'done',
    looks: /^(Edit|Write|NotebookEdit)$/.test(call.tool) ? 3 : 2,
  })),
]

for (const { event, beneath, raise, answer, looks, isPlain = false } of passing) {
  test(`${event} goes through the mod once as Claude Code answers, and is no fault`, async ($, on) => {
    const inTree = { files: { ...worked(me).files, [`${ownTree}/.git`]: '' } }
    const engine = makeCaller(isPlain ? {} : inTree)
    answerFrom(engine, on, me)
    mock.env(on, { HOME: '/home/ada' })
    mock.clock(on, { now })
    let listed = 0
    on('agent.list', () => {
      listed += 1
      return { value: [{ id: 'a1', type: 'orchestra:writer' } as AgentInfo] }
    })
    on('tool.check', () => ({ decision: 'allow' as const }))
    let times = 0
    beneath(on, () => {
      times += 1
    })
    const answered = await raise($)
    expect([answered, times, listed, faultsIn(engine)]).toEqual([answer, 1, looks, []])
  })
}

for (const call of [
  { tool: 'Bash', command: 'git status' },
  { tool: 'Edit', file_path: '/shop/a.txt', old_string: 'a', new_string: 'b' },
] as const) {
  test(`a call of ${call.tool} goes on once past a handler that breaks before it, and one fault is recorded`, async ($, on) => {
    const engine = makeCaller(worked(me))
    answerFrom(engine, on, me)
    mock.env(on, { HOME: '/home/ada' })
    mock.clock(on, { now })
    on('tool.check', () => ({ decision: 'allow' as const }))
    // A list that is none breaks the first look at whose call it is, which is the handler's own.
    let looks = 0
    on('agent.list', () => {
      looks += 1
      return { value: looks === 1 ? (null as unknown as []) : [] }
    })
    let times = 0
    on('tool.call', { tool: /^(Bash|Edit)$/ }, () => {
      times += 1
      return { result: 'done' }
    })
    const { result } = await $.tool.call({ ...call, agentId: 'a1' })
    expect([result, times, faultsIn(engine).length]).toEqual(['done', 1, 1])
  })
}

test('the mod registers its tools with their fields, answers one, logs the week and steps back', async ($, on) => {
  const mine = { conversations: [{ id: me, title: null, since: recorded.createdAt }] }
  const engine = makeCaller(worked(me, mine))
  answerFrom(engine, on, me)
  mock.env(on, { HOME: '/home/ada' })
  mock.clock(on, { now })
  on('agent.list', () => ({ value: [] }))
  const tools: { name: string; description?: string; inputSchema?: object }[] = []
  on('tool.register', (_$, e) => {
    tools.push(e)
    return { deny: 'it is only listed' }
  })
  const said: string[] = []
  on('session.append', (_$, e) => {
    said.push(JSON.stringify(e))
    return { deny: 'it is only listed' }
  })

  await $.session.start({ cwd: '/shop', surface: null, isInteractive: true })
  expect(tools.map(({ name }) => name)).toEqual([
    'begin',
    'open',
    'status',
    'doctor',
    'config',
    'override',
    'plan',
    'brief',
    'report',
    'stop',
    'land',
    'gate',
    'discard',
    'undo',
    'end',
  ])
  expect(tools.find(({ name }) => name === 'override')).toMatchObject({
    description: 'Passes the next refusal by rule, once',
    inputSchema: { required: ['reason'] },
  })

  const { result, deny } = await $.tool.call({ tool: 'mcp__orchestra__config' })
  expect(deny).toBeUndefined()
  expect(result).toContain('usageStopPercent: 70 (default)')

  await $.session.measure({
    context: { tokens: 1, window: 1_000_000, percent: 0 },
    rateLimits: [{ kind: 'seven_day', percentUsed: 50, resetsAt: '2030-01-01T00:00:00.000Z' }],
    cost: { usd: 0 },
    changed: ['rateLimits'],
  })
  expect(logged(engine)).toEqual(['usage'])

  engine.files.set(held, JSON.stringify({ conversation: 'other', title: 'Shop 2', work: 'shop' }))
  await $.turn.start({ text: '', turnId: 'one' })
  expect(said.join()).toContain('This work goes on in')
})

test('beside the conversation that was cleared right before, a typed begin asks nothing', async ($, on) => {
  const given = worked('cleared')
  const line = { at: recorded.createdAt, kind: 'opened', session: 'shop-1', conversation: 'cleared' }
  const log = { [`${data}/shop/log/0001.jsonl`]: `${JSON.stringify(line)}\n` }
  const engine = makeCaller({ files: { ...given.files, ...log } })
  answerFrom(engine, on, me)
  mock.env(on, { HOME: '/home/ada' })
  mock.clock(on, { now })
  const asked: string[] = []
  on('tool.call', { tool: 'AskUserQuestion' }, (_$, e) => {
    asked.push(e.tool)
    return { deny: 'nobody answers' }
  })

  await $.session.end({ reason: 'clear', sessionId: 'cleared', resume: { id: 'cleared' } })
  const { exitCode } = await $.command.run({
    command: 'orchestra:do',
    args: 'begin',
    origin: { kind: 'composer' },
    presentation: { isFullscreen: false, columns: 80 },
  })
  expect([asked, exitCode]).toEqual([[], 0])
  expect(engine.files.get(held)).toContain(me)
})

for (const { what, conversation, isStarted, isInFolder, looks } of [
  { what: 'a session that starts', conversation: me, isStarted: true, isInFolder: true, looks: 1 },
  { what: 'a fork', conversation: 'a-fork', isStarted: true, isInFolder: true, looks: 1 },
  // `/resume` in a running Claude Code sets the state back and raises no `session.start`.
  { what: 'a conversation taken up again', conversation: me, isStarted: false, isInFolder: true, looks: 1 },
  { what: 'a chat where nobody works', conversation: me, isStarted: true, isInFolder: false, looks: 0 },
]) {
  test(`${what} looks through the works ${String(looks)} times, however long it goes on`, async ($, on) => {
    const { files = {} } = worked(me, { conversations: [{ id: me, title: null, since: recorded.createdAt }] })
    const engine = makeCaller({ files })
    if (!isInFolder) engine.files.delete(held)
    const asked: string[] = []
    const { list, read } = engine.$.fs
    const fs = {
      ...engine.$.fs,
      list: (path: string) => {
        asked.push(path)
        return list(path)
      },
      read: (path: string) => {
        asked.push(path)
        return read(path)
      },
    }
    answerFrom({ $: { ...engine.$, fs } as unknown as EngineInterface }, on, conversation)
    mock.env(on, { HOME: '/home/ada' })
    mock.clock(on, { now })
    const turn = async (turnId: string): Promise<boolean> => {
      await $.prompt.submit({ text: 'go on', wait: false, origin: { kind: 'composer' } })
      // Read before the turn starts, since its first request does not wait for `turn.start`.
      const provider = { plugin: 'orchestra@inline', tier: 'user' } as const
      const { isOffered } = await $.tool.offer({ tool: 'mcp__orchestra__status', provider, for: 'list' })
      await $.turn.start({ text: 'go on', turnId })
      return isOffered
    }

    if (isStarted) await $.session.start({ cwd: '/shop', surface: null, isInteractive: true })
    expect(await turn('one')).toBe(conversation === me && isInFolder)
    for (let call = 0; call < 10; call += 1) await $.tool.call({ tool: 'mcp__orchestra__config' })
    await turn('two')
    expect(asked.filter((path) => path === data)).toHaveLength(looks)
    if (isInFolder) return
    expect(asked.filter((path) => path.endsWith('/work.json'))).toEqual([])
    const before = asked.length
    await turn('three')
    expect(asked).toHaveLength(before)
  })
}
