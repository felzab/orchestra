// What the registered mod does where nothing of its own breaks. The cases of orchestra's own events go red where
// mod/index.ts leaves one of their handlers out. That of an agent's hooks goes red where one of them does not pass its
// event on as it came, starts an agent twice, or records a fault; it stays green with the hooks left out, since nothing
// then stands between. That of a failure beneath goes red where the mod records it or runs what failed a second time.
// `settings.read` stands in none, since the test kit raises it nowhere: its function has a test in tests/settings.test.ts.
import type { AgentInfo, EngineInterface } from 'claude-code'
import { type Engine, expect, mock, test } from 'claude-code/testing'
import { awayTexts } from '../mod/text/away.ts'
import { releaseTexts } from '../mod/text/release.ts'
import { agentFiles, answerFrom, data, faultsIn, held, logged, makeCaller, me, recorded, worked } from './caller.ts'
import { loadLimit } from './engine.ts'

const now = Date.UTC(2026, 0, 2, 3, 4, 5)
const provider = { plugin: 'orchestra@inline', tier: 'user' } as const
const spawned = {
  tool_use_id: 'u1',
  prompt: 'Read the order.',
  description: 'Build',
  subagentType: 'general-purpose',
  provider,
  parentModel: 'claude-opus-5-5',
  background: true,
  fork: false,
} as const

const question = {
  tool: 'AskUserQuestion' as const,
  questions: [
    {
      question: 'Which colour?',
      header: 'Colour',
      multiSelect: false,
      options: [
        { label: 'Red', description: 'The first' },
        { label: 'Blue', description: 'The second' },
      ],
    },
  ],
}
const typed = { origin: { kind: 'composer' }, presentation: { isFullscreen: false, columns: 80 } } as const
const turnEnd = { answer: 'done', durationMs: 1, isAborted: false, turnId: 't1', reason: 'answer' } as const
const message = { role: 'user' as const, text: 'What came before.', toolUses: [] }
const ended = { agentId: 'a1', subagentType: 'general-purpose', provider, status: 'completed' } as const

test('an agent starts, works, asks, is checked and ends through the mod as Claude Code answers', { timeoutMs: loadLimit }, async ($, on) => {
  const engine = makeCaller()
  answerFrom(engine, on, me)
  mock.env(on, { HOME: '/home/ada' })
  mock.clock(on, { now })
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
  const listed = { id: 'a1', type: 'general-purpose', name: 'CHECK', status: 'running', kind: 'local_agent' }
  on('agent.list', () => ({ value: [listed as AgentInfo] }))

  const agent = await $.tool.call({ tool: 'Agent', description: 'Build', prompt: 'Read the order.' })
  const sent = await $.tool.call({ tool: 'SendMessage', to: 'main', message: 'Done?' })
  const started = await $.agent.spawn(spawned)
  const stream = $.turn.step({ turnId: 't1', index: 0, model: 'claude-opus-5-5', messageCount: 1, agentId: 'a1' })
  const last = await stream.next()
  expect(last).toEqual({ done: true, value: step })
  const reported = await $.agent.report({ ...ended, text: 'done' })
  const checked = await $.tool.check({ tool: 'Read', input: { file_path: '/shop/a.txt' }, agentId: 'a1' })

  expect([agent.result, sent.result, starts]).toEqual(['started', 'queued', 1])
  expect(started).toMatchObject({ model: 'claude-opus-5-5', agentId: 'a1' })
  expect([reported.text, checked.decision]).toEqual(['beneath', 'ask'])
  expect(faultsIn(engine)).toEqual([])
})

test("what breaks beneath a hook that goes on is Claude Code's own: it is run once and is no fault", { timeoutMs: loadLimit }, async ($, on) => {
  const engine = makeCaller()
  // Claude Code's own start and end of a session and its own command are this test's, below.
  answerFrom(engine, on, me, ['session.start', 'session.end', 'command.run'])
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
  on('session.end', broken('session.end'))
  on('tool.call', { tool: 'Agent' }, broken('Agent'))
  on('tool.call', { tool: 'SendMessage' }, broken('SendMessage'))
  on('tool.call', { tool: 'AskUserQuestion' }, broken('AskUserQuestion'))
  on('classic.PermissionRequest', broken('classic.PermissionRequest'))
  on('classic.UserPromptSubmit', broken('classic.UserPromptSubmit'))
  on('command.run', { command: 'autocompact' }, broken('autocompact'))
  on('turn.complete', broken('turn.complete'))
  on('session.compact', broken('session.compact'))
  on('agent.spawn', broken('agent.spawn'))
  on('agent.report', broken('agent.report'))
  // Claude Code checks the two calls too, which go through.
  on('tool.check', (_$, e) => (e.tool === 'Read' ? broken('tool.check')() : { decision: 'allow' as const }))
  on('turn.step', async function* () {
    yield { kind: 'text' as const, index: 0, text: 'half' }
    return broken('turn.step')()
  })
  const chunks: unknown[] = []
  const stream = async (): Promise<void> => {
    const step = { turnId: 't1', index: 0, model: 'claude-opus-5-5', messageCount: 1, agentId: 'a1' }
    for await (const chunk of $.turn.step(step)) chunks.push(chunk)
  }

  const raised: readonly (readonly [string, () => Promise<unknown>])[] = [
    ['session.start', () => $.session.start({ cwd: '/shop', surface: null, isInteractive: true })],
    ['Agent', () => $.tool.call({ tool: 'Agent', description: 'Build', prompt: 'Read the order.' })],
    ['SendMessage', () => $.tool.call({ tool: 'SendMessage', to: 'main', message: 'Done?' })],
    ['AskUserQuestion', () => $.tool.call(question)],
    ['classic.PermissionRequest', () => $.classic.PermissionRequest({ tool_name: 'Bash', tool_input: {} })],
    ['classic.UserPromptSubmit', () => $.classic.UserPromptSubmit({ prompt: 'go on' })],
    ['autocompact', () => $.command.run({ ...typed, command: 'autocompact', args: '400000' })],
    ['turn.complete', () => $.turn.complete(turnEnd)],
    ['session.compact', () => $.session.compact({ trigger: 'auto', messages: [message] })],
    ['agent.spawn', () => $.agent.spawn(spawned)],
    ['turn.step', stream],
    ['agent.report', () => $.agent.report({ ...ended, text: 'done' })],
    ['tool.check', () => $.tool.check({ tool: 'Read', input: { file_path: '/shop/a.txt' }, agentId: 'a1' })],
    ['session.end', () => $.session.end({ reason: 'clear', sessionId: me, resume: { id: me } })],
  ]
  for (const [event, raise] of raised) {
    const isFailed = await raise().then(
      () => false,
      () => true,
    )
    expect([event, isFailed, runs[event], faultsIn(engine)]).toEqual([event, true, 1, []])
  }
  expect(chunks).toEqual([{ kind: 'text', index: 0, text: 'half' }])
})

/** The tree of the agent `a1`, outside which its changes are refused. */
const ownTree = '/shop/.claude/worktrees/agent-a1'

test("in a live session an agent's tree is made once and noted, its unused one is kept, and any other is released once", { timeoutMs: loadLimit }, async ($, on) => {
  const { files } = worked(me, { conversations: [{ id: me, title: null, since: recorded.createdAt }] })
  const engine = makeCaller({ files: { ...files, ...agentFiles('a7', 'CHECK-2') } })
  answerFrom(engine, on, me)
  mock.env(on, { HOME: '/home/ada' })
  mock.clock(on, { now })
  on('agent.list', () => ({ value: [] }))
  on('tool.register', () => ({ deny: 'it is only listed' }))
  const made = { path: '/trees/one', vcs: 'git', branch: 'worktree-agent-a1' }
  const reached: string[] = []
  on('vcs.isolate', () => (reached.push('isolate'), made))
  on('vcs.release', () => (reached.push('release'), { isReleased: true as const }))
  await $.session.start({ cwd: '/shop', surface: null, isInteractive: true })
  const isolated = { name: 'agent-a1', from: '/shop', for: 'agent', agentId: 'a1', base: 'head' } as const
  expect(await $.vcs.isolate(isolated)).toEqual(made)
  expect(logged(engine)).toEqual(['treeMade'])
  const released = { ...made, name: 'agent-a1', agentId: 'a1', isDiscard: false, reason: 'the subagent ended' }
  expect(await $.vcs.release({ ...released, agentId: 'a7' })).toEqual({ kept: releaseTexts.kept })
  expect(await $.vcs.release(released)).toEqual({ isReleased: true })
  expect([reached, faultsIn(engine)]).toEqual([['isolate', 'release'], []])
})

test('a prompt for permission is refused with its reason while the person is away, and does not open', { timeoutMs: loadLimit }, async ($, on) => {
  const { files = {} } = worked(me, { conversations: [{ id: me, title: null, since: recorded.createdAt }] })
  const work = `${data}/shop/work.json`
  const away = { ...(JSON.parse(files[work] ?? '') as object), away: { since: recorded.createdAt } }
  const engine = makeCaller({ files: { ...files, [work]: JSON.stringify(away) } })
  answerFrom(engine, on, me)
  mock.env(on, { HOME: '/home/ada' })
  mock.clock(on, { now })
  on('agent.list', () => ({ value: [] }))
  on('tool.register', () => ({ deny: 'it is only listed' }))
  on('session.redact', (_$, e) => ({ value: e.text }))
  let opened = 0
  on('classic.PermissionRequest', () => ((opened += 1), {}))
  await $.session.start({ cwd: '/shop', surface: null, isInteractive: true })
  const answer = await $.classic.PermissionRequest({ tool_name: 'Bash', tool_input: { command: 'make' } })
  expect(answer).toEqual({ decision: { behavior: 'deny', message: awayTexts.noPrompt(true) } })
  expect([opened, faultsIn(engine)]).toEqual([0, []])
})

test('each call of a tool goes through the mod once as Claude Code answers, and is no fault', { timeoutMs: loadLimit }, async ($, on) => {
  const engine = makeCaller({ files: { ...worked(me).files, ...agentFiles('a1', 'CHECK'), [`${ownTree}/.git`]: '' } })
  answerFrom(engine, on, me)
  mock.env(on, { HOME: '/home/ada' })
  mock.clock(on, { now })
  const count = { listed: 0, times: 0 }
  on('agent.list', () => {
    count.listed += 1
    return { value: [{ id: 'a1', type: 'general-purpose' } as AgentInfo] }
  })
  on('tool.check', () => ({ decision: 'allow' as const }))
  on('tool.call', { tool: /^(Bash|PowerShell|Edit|Write|NotebookEdit|Read|Grep)$/ }, () => {
    count.times += 1
    return { result: 'done' }
  })
  // How often orchestra looks at Claude Code's list on whose agent it is: once before the call runs, once more for the
  // fence over a change, and once at its verdict. A tool that mod/index.ts leaves out of a hook goes red by this alone.
  for (const [looks, call] of [
    [2, { tool: 'Bash', command: 'git status' }],
    [2, { tool: 'PowerShell', command: 'git status' }],
    [3, { tool: 'Edit', file_path: `${ownTree}/a.txt`, old_string: 'a', new_string: 'b' }],
    [3, { tool: 'Write', file_path: `${ownTree}/a.txt`, content: 'b' }],
    [3, { tool: 'NotebookEdit', notebook_path: `${ownTree}/a.ipynb`, new_source: 'b' }],
    [2, { tool: 'Read', file_path: '/shop/a.txt' }],
    [2, { tool: 'Grep', pattern: 'till', path: '/shop' }],
  ] as const) {
    Object.assign(count, { listed: 0, times: 0 })
    const { result } = await $.tool.call({ ...call, agentId: 'a1' })
    expect([call.tool, result, count, faultsIn(engine)]).toEqual([call.tool, 'done', { listed: looks, times: 1 }, []])
  }
})

test('a call goes on once past a handler that breaks before it, and one fault is recorded', { timeoutMs: loadLimit }, async ($, on) => {
  const engine = makeCaller(worked(me))
  answerFrom(engine, on, me)
  mock.env(on, { HOME: '/home/ada' })
  mock.clock(on, { now })
  on('tool.check', () => ({ decision: 'allow' as const }))
  // A list that is none breaks the first look at whose call it is, which is the handler's own.
  const count = { looks: 0, times: 0 }
  on('agent.list', () => {
    count.looks += 1
    return { value: count.looks === 1 ? (null as unknown as []) : [] }
  })
  on('tool.call', { tool: /^(Bash|Edit|SendMessage)$/ }, () => {
    count.times += 1
    return { result: 'done' }
  })
  const faults = (): number =>
    faultsIn(engine).reduce(
      (sum, path) => sum + (JSON.parse(engine.files.get(path) ?? '') as { count: number }).count,
      0,
    )
  for (const [index, call] of [
    { tool: 'Bash', command: 'git status', agentId: 'a1' },
    { tool: 'Edit', file_path: '/shop/a.txt', old_string: 'a', new_string: 'b', agentId: 'a1' },
    { tool: 'SendMessage', to: 'CHECK-2', message: 'Go on.' },
  ].entries()) {
    Object.assign(count, { looks: 0, times: 0 })
    const { result } = await $.tool.call(call as unknown as Parameters<Engine['tool']['call']>[0])
    expect([call.tool, result, count.times, faults()]).toEqual([call.tool, 'done', 1, index + 1])
  }
})

test('past a handler that breaks a push stays here and is told as that, and any other command runs', { timeoutMs: loadLimit }, async ($, on) => {
  const engine = makeCaller(worked(me, { conversations: [{ id: me, title: null, since: recorded.createdAt }] }))
  let isBroken = false
  on('session.root', () => ({ value: isBroken ? (null as unknown as string) : '/shop' }))
  const shown: string[] = []
  on('ui.log', (_$, e) => {
    if (e.to !== 'debug') shown.push(e.text)
    return { value: undefined }
  })
  const others = ((event: string, ...rest: []) =>
    event === 'ui.log' ? undefined : (on as (...args: unknown[]) => unknown)(event, ...rest)) as unknown as typeof on
  answerFrom(engine, others, me, ['session.root'])
  mock.env(on, { HOME: '/home/ada' })
  mock.clock(on, { now })
  on('agent.list', () => ({ value: [] }))
  on('tool.register', () => ({ deny: 'it is only listed' }))
  const ran: string[] = []
  on('tool.call', { tool: /^(Bash|PowerShell)$/ }, (_$, e) => (ran.push(String((e as { readonly command?: unknown }).command)), { result: 'done' }))
  const denied = async (tool: 'Bash' | 'PowerShell', command: string) => (await $.tool.call({ tool, command })).deny
  await $.session.start({ cwd: '/shop', surface: null, isInteractive: true })
  isBroken = true
  expect(await denied('Bash', 'git push')).toContain('since the look for keys could not run')
  expect(shown.join()).toContain(
    'Orchestra had a fault of its own in "the look for keys before something is published". Your project is not the cause, ' +
      'and you need do nothing unless Claude asks you.',
  )
  expect(shown.join()).not.toContain('your work goes on')
  expect(await denied('PowerShell', 'git push')).toContain('since the look for keys could not run')
  expect([await denied('Bash', 'git status'), ran]).toEqual([undefined, ['git status']])
})

test("the ask tool and a turn's end go on once past a handler that breaks, and each fault is recorded", { timeoutMs: loadLimit }, async ($, on) => {
  const engine = makeCaller(worked(me, { conversations: [{ id: me, title: null, since: recorded.createdAt }] }))
  let isBroken = false
  // A folder that is none breaks each handler's first look, which is its own.
  on('session.root', () => ({ value: isBroken ? (null as unknown as string) : '/shop' }))
  answerFrom(engine, on, me, ['session.root'])
  mock.env(on, { HOME: '/home/ada' })
  mock.clock(on, { now })
  on('agent.list', () => ({ value: [] }))
  on('tool.register', () => ({ deny: 'it is only listed' }))
  const reached: string[] = []
  on('tool.call', { tool: 'AskUserQuestion' }, () => (reached.push('asked'), { result: 'Blue' }))
  on('turn.complete', (_$, e) => (reached.push('ended'), { text: e.answer }))
  await $.session.start({ cwd: '/shop', surface: null, isInteractive: true })
  isBroken = true
  expect((await $.tool.call(question)).result).toBe('Blue')
  expect([reached, faultsIn(engine).length]).toEqual([['asked'], 1])
  expect((await $.turn.complete(turnEnd)).text).toBe('done')
  expect([reached, faultsIn(engine).length]).toEqual([['asked', 'ended'], 2])
})

test('the mod registers its tools with their fields, answers one, logs the week and steps back', { timeoutMs: loadLimit }, async ($, on) => {
  const mine = { conversations: [{ id: me, title: null, since: recorded.createdAt }] }
  const engine = makeCaller(worked(me, mine))
  answerFrom(engine, on, me)
  mock.env(on, { HOME: '/home/ada' })
  mock.clock(on, { now })
  on('agent.list', () => ({ value: [] }))
  const tools: { name: string }[] = []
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
  expect(tools.find(({ name }) => name === 'override')).toMatchObject({
    description: 'Passes the next refusal by rule, once',
    inputSchema: { required: ['reason'] },
  })

  const { result, deny } = await $.tool.call({ tool: 'mcp__orchestra__config' })
  expect(deny).toBeUndefined()
  expect(result).toContain('usageStopPercent: ')

  await $.session.measure({
    context: { tokens: 1, window: 1_000_000, percent: 0 },
    rateLimits: [{ kind: 'seven_day', percentUsed: 50, resetsAt: '2030-01-01T00:00:00.000Z' }],
    cost: { usd: 0 },
    changed: ['rateLimits'],
  })
  expect(logged(engine)).toEqual(['usage'])

  engine.files.set(held, JSON.stringify({ conversation: 'other', title: 'Shop 2', work: 'shop' }))
  await $.turn.start({ text: '', turnId: 'one' })
  expect(said.join()).toContain('Orchestra works in')
})

test('beside the conversation that was cleared right before, a typed begin asks nothing', { timeoutMs: loadLimit }, async ($, on) => {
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

for (const { what, conversation, isInFolder, looks } of [
  { what: 'a session that starts', conversation: me, isInFolder: true, looks: 1 },
  { what: 'a fork', conversation: 'a-fork', isInFolder: true, looks: 1 },
  { what: 'a chat where nobody works', conversation: me, isInFolder: false, looks: 0 },
]) {
  test(`${what} looks through the works ${String(looks)} times, however long it goes on`, { timeoutMs: loadLimit }, async ($, on) => {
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
      const { isOffered } = await $.tool.offer({ tool: 'mcp__orchestra__status', provider, for: 'list' })
      await $.turn.start({ text: 'go on', turnId })
      return isOffered
    }

    await $.session.start({ cwd: '/shop', surface: null, isInteractive: true })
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
