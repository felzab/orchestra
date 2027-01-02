// The registered mod as a whole: what it passes on, what it does where a handler of its own breaks, and a work from its opening
// over the check to its end. A table holds that each other event reaches its handler, and that its answer comes back. The first
// cases go red where mod/index.ts does not pass an event on as it came, runs what lies beneath twice, or records a failure that
// is Claude Code's own.
import { type Engine, expect, type MockClock, test } from 'claude-code/testing'
import type { Said } from '../types/index.d.ts'
import type { Work } from '../mod/core/work.ts'
import { awayTexts } from '../mod/text/away.ts'
import { faultTexts } from '../mod/text/fault.ts'
import { copyTexts } from '../mod/text/folder.ts'
import { searchTexts } from '../mod/text/guards.ts'
import { opening } from '../mod/text/week.ts'
import { answerFrom, data, faultsIn, inProject, makeCaller, me, started } from './caller.ts'
import { loadLimit, now, standIn } from './engine.ts'

const provider = { plugin: 'orchestra@inline', tier: 'user' } as const
const model = 'claude-opus-5-6'
const spawned = {
  tool_use_id: 'u1',
  prompt: 'Look at it.',
  description: 'Check',
  subagentType: 'orchestra:check',
  provider,
  parentModel: model,
  background: true,
  fork: false,
} as const
const isolated = { name: 'agent-a1', from: '/shop', for: 'agent', agentId: 'a1', base: 'fresh' } as const
const reported = { agentId: 'a1', subagentType: 'orchestra:check', provider, status: 'completed', text: 'All is well.' } as const
const turnEnd = { answer: 'done', durationMs: 1, isAborted: false, turnId: 't1', reason: 'answer' } as const
const question = {
  tool: 'AskUserQuestion',
  questions: [
    { question: 'Which colour?', header: 'Colour', multiSelect: false, options: [{ label: 'Red', description: 'The first' }] },
  ],
} as const

test(
  "what breaks beneath a hook is Claude Code's own: it is run once and is no fault",
  { timeoutMs: loadLimit },
  async ($, on) => {
    const engine = makeCaller()
    answerFrom(engine, on, ['session.start', 'session.end'])
    const runs: Record<string, number> = {}
    const broken = (event: string) => () => {
      runs[event] = (runs[event] ?? 0) + 1
      return Promise.reject(new Error(`${event} broke beneath`))
    }
    on('session.start', broken('session.start'))
    on('session.end', broken('session.end'))
    on('session.compact', broken('session.compact'))
    on('tool.call', broken('tool.call'))
    on('tool.check', broken('tool.check'))
    on('classic.PermissionRequest', broken('classic.PermissionRequest'))
    on('classic.UserPromptSubmit', broken('classic.UserPromptSubmit'))
    on('turn.complete', broken('turn.complete'))
    on('agent.spawn', broken('agent.spawn'))
    on('agent.report', broken('agent.report'))
    on('vcs.isolate', broken('vcs.isolate'))

    const raised: readonly (readonly [string, () => Promise<unknown>])[] = [
      ['session.start', () => $.session.start(started)],
      ['tool.call', () => $.tool.call({ tool: 'Agent', description: 'Build', prompt: 'Look at it.' })],
      ['tool.call', () => $.tool.call({ tool: 'Bash', command: 'ls' })],
      ['tool.call', () => $.tool.call(question as unknown as Parameters<Engine['tool']['call']>[0])],
      ['tool.check', () => $.tool.check({ tool: 'Read', input: { file_path: '/shop/a.txt' }, agentId: 'a1' })],
      ['tool.check', () => $.tool.check({ tool: 'Bash', input: { command: 'ls' } })],
      ['classic.PermissionRequest', () => $.classic.PermissionRequest({ tool_name: 'Bash', tool_input: {} })],
      ['classic.UserPromptSubmit', () => $.classic.UserPromptSubmit({ prompt: 'go on' })],
      ['turn.complete', () => $.turn.complete(turnEnd)],
      [
        'session.compact',
        () => $.session.compact({ trigger: 'auto', messages: [{ role: 'user', text: 'Before.', toolUses: [] }] }),
      ],
      ['agent.spawn', () => $.agent.spawn(spawned)],
      ['vcs.isolate', () => $.vcs.isolate(isolated)],
      ['agent.report', () => $.agent.report(reported)],
      ['session.end', () => $.session.end({ reason: 'clear', sessionId: me, resume: { id: me } })],
    ]
    for (const [event, raise] of raised) {
      runs[event] = 0
      const isFailed = await raise().then(
        () => false,
        () => true,
      )
      expect([event, isFailed, runs[event], faultsIn(engine)]).toEqual([event, true, 1, []])
    }
  },
)

test(
  'an action goes on once past a handler that breaks, but for the copy of an agent',
  { timeoutMs: loadLimit },
  async ($, on) => {
    const engine = makeCaller({ work: {} })
    // What the look for the work of this conversation needs.
    engine.$.session.id = () => Promise.reject(new Error('planted'))
    answerFrom(engine, on)
    const reached: string[] = []
    on('tool.call', (_$, e) => (reached.push(e.tool), { result: 'done' }))
    on('agent.spawn', () => (reached.push('agent.spawn'), { model, agentId: 'a1' }))
    on('vcs.isolate', () => (reached.push('vcs.isolate'), { deny: 'It makes none.' }))
    expect(
      (await $.tool.call({ tool: 'Agent', description: 'Check', prompt: 'Look.', subagent_type: 'orchestra:check' })).result,
    ).toBe('done')
    expect(await $.agent.spawn(spawned)).toMatchObject({ agentId: 'a1' })
    expect(await $.vcs.isolate(isolated)).toEqual({ deny: copyTexts.broke })
    expect(reached).toEqual(['Agent', 'agent.spawn'])
    // Nothing stands beneath a command that the program answers itself.
    const typed = { command: 'orchestra:stop', args: '', origin: { kind: 'composer' }, presentation: { isFullscreen: false, columns: 80 } } as const
    expect(await $.command.run(typed)).toEqual({ text: faultTexts.noAnswer, exitCode: 1 })
  },
)

type Caller = ReturnType<typeof makeCaller>
type Call = Parameters<Engine['tool']['call']>[0]
const ago = (minutes: number): string => new Date(now - minutes * 60_000).toISOString()
const read = { tool: 'Read', input: { file_path: `${data}/works/shop/answers.jsonl` } } as const
/** Claude Code's own words for a refusal. */
const barred = 'File is denied by your permission settings.'
const inCopy = { ...read, input: { file_path: '/shop/.claude/worktrees/agent-a1/a.txt' }, agentId: 'a1' }
const stash = { tool: 'Bash', input: { command: 'git stash' }, tool_use_id: 'u1' } as const
const week = { kind: 'seven_day', percentUsed: 99 } as const
const hours = { kind: 'five_hour', percentUsed: 100, resetsAt: ago(-60) } as const
const limited = { ...turnEnd, reason: 'error' } as const
/** What Claude Code answers for a command that it moved to the background at its time limit. */
const moved = { timedOutAfterMs: 120_000, backgroundTaskId: 'b1' }

/**
 * What only the handler of this event brings about, `seen` telling it from what Claude Code answers and from the engine. The
 * state that Claude Code gives back and `session.load` are raised by no test, and are seen in a real run alone.
 */
const events: readonly {
  readonly event: string
  readonly work?: Partial<Work>
  readonly seen: ($: Engine, engine: Caller, clock: MockClock) => Promise<unknown>
  readonly wanted: unknown
}[] = [
  {
    event: 'session.start',
    seen: async ($) => {
      await $.session.start(started)
      return (await $.tool.offer({ tool: 'mcp__orchestra__begin', provider } as Parameters<Engine['tool']['offer']>[0])).isOffered
    },
    wanted: true,
  },
  {
    event: 'prompt.submit',
    work: { awaySince: ago(9) },
    seen: async ($) => (await $.prompt.submit({ text: 'hello', wait: false, origin: { kind: 'composer' } })).context,
    wanted: [awayTexts.forClaude(ago(9))],
  },
  {
    event: 'turn.complete at the five-hour limit',
    work: { awaySince: ago(9) },
    seen: async ($, { submitted }, clock) => {
      await $.turn.complete(limited)
      await clock.advance(66 * 60_000)
      return submitted
    },
    wanted: [`${opening} ${awayTexts.alone}`],
  },
  {
    event: 'turn.start',
    work: { awaySince: ago(9) },
    seen: async ($, { submitted }, clock) => {
      await $.turn.complete(limited)
      await $.turn.start({ text: '', turnId: 't2' })
      await clock.advance(66 * 60_000)
      return submitted
    },
    wanted: [],
  },
  {
    event: 'tool.call of a search',
    seen: async ($) => (await $.tool.call({ tool: 'Bash', command: 'grep -r till .' })).result,
    wanted: { stderr: searchTexts.stopped(120) },
  },
  {
    event: 'session.compact',
    seen: async ($, { appended }) => {
      await $.session.compact({ trigger: 'auto', messages: [{ role: 'user', text: 'Before.', toolUses: [] }] })
      return appended.length
    },
    wanted: 1,
  },
  {
    event: 'classic.UserPromptSubmit',
    seen: async ($, { record }) => {
      const { sessionTitle } = await $.classic.UserPromptSubmit({ prompt: 'go on', session_title: 'My till' })
      return [record().title, sessionTitle]
    },
    wanted: ['My till', undefined],
  },
  {
    event: 'turn.complete',
    work: { awaySince: ago(9) },
    seen: async ($, { record }) => {
      await $.turn.complete(turnEnd)
      return record().told
    },
    wanted: ['alone'],
  },
  {
    event: 'session.measure',
    seen: async ($, { appended }) => {
      await $.session.start(started)
      await $.session.measure({ context: { window: 1_000_000 }, rateLimits: [week], changed: ['rateLimits'] })
      return appended.length
    },
    wanted: 1,
  },
  {
    event: 'tool.call of any tool',
    work: { workedAt: ago(4) },
    seen: async ($, { record }) => {
      await $.tool.call({ tool: 'Read', file_path: '/shop/a.txt' } as Call)
      return record().workedAt
    },
    wanted: ago(0),
  },
  { event: 'tool.check of a shell', seen: async ($) => (await $.tool.check(stash)).decision, wanted: 'deny' },
  { event: 'tool.check in a copy', seen: async ($) => (await $.tool.check(inCopy)).reason, wanted: copyTexts.denied('Read(//shop/a.txt)', barred) },
  { event: "tool.check of orchestra's own file", seen: async ($) => (await $.tool.check(read)).decision, wanted: 'allow' },
  {
    event: 'tool.call of a dialog',
    work: { awaySince: ago(9) },
    seen: async ($) => (await $.tool.call(question as unknown as Call)).deny,
    wanted: `${awayTexts.noDialog} ${awayTexts.kept}`,
  },
  {
    event: 'classic.PermissionRequest',
    work: { awaySince: ago(9) },
    seen: async ($) => (await $.classic.PermissionRequest({ tool_name: 'Bash', tool_input: {} })).decision,
    wanted: { behavior: 'deny', message: awayTexts.noPrompt(true) },
  },
]

for (const { event, work = {}, seen, wanted } of events) {
  test(`the handler of ${event} is reached, and what it answers comes back`, { timeoutMs: loadLimit }, async ($, on) => {
    const engine = makeCaller({ work, files: { [read.input.file_path]: '' } })
    const usage = { startedAt: 0, context: { window: 1_000_000 }, rateLimits: event === 'session.measure' ? [week] : [hours] }
    const clock = answerFrom({ ...engine, $: standIn(engine.$, { session: { usage: () => Promise.resolve(usage) } }) }, on)
    on('session.cwd', () => ({ value: '/shop' }))
    on('session.append', (_$, e, next) => {
      engine.appended.push({ text: JSON.stringify(e.message.content) })
      return next(e)
    })
    on('state.get', { plugin: 'engine', key: 'rules' }, () => ({
      value: { value: { rules: [{ behavior: 'deny', rule: 'Read(//shop/a.txt)' }], directories: [] }, version: 1 },
    }))
    // Claude Code's own verdict: the rule bars the file in the project, any other is asked about, and all else runs.
    on('tool.check', (_$, { input }) => {
      const { file_path: path } = input as { readonly file_path?: string }
      if (path?.endsWith('/shop/a.txt') === true) return { decision: 'deny', rule: 'Read(//shop/a.txt)', reason: barred }
      return { decision: path === undefined ? 'allow' : 'ask' }
    })
    on('tool.call', (_$, e) => ({ result: e.tool === 'Bash' ? moved : 'done' }))
    on('session.compact', (_$, e) => ({ messages: e.messages }))
    on('turn.complete', (_$, e) => ({ text: e.answer }))
    on('classic.UserPromptSubmit', () => ({}))
    on('classic.PermissionRequest', () => ({}))
    expect(await seen($, engine, clock)).toEqual(wanted)
  })
}

test(
  'of dialogs that overlap, and of prompts typed while `open` runs, every word stands in the work',
  { timeoutMs: loadLimit },
  async ($, on) => {
    const engine = inProject(makeCaller())
    // One is typed as `open` writes down what waited.
    let within: Promise<unknown> | undefined
    const write = async (path: string, text: string) => {
      if (within === undefined && path.includes('answers.jsonl')) await (within = typed('And in red'))
      return engine.$.fs.write(path, text)
    }
    answerFrom({ ...engine, $: standIn(engine.$, { fs: { write } }) }, on)
    /** What a handler that stands open waits for. */
    const held: (() => void)[] = []
    const hold = () => new Promise<void>((resolve) => void held.push(resolve))
    const reach = async (count: number) => {
      while (held.length < count) await Promise.resolve()
    }
    let isSlow = false
    on('session.messages', async () => {
      if (isSlow) await hold()
      return { value: [] }
    })
    on('tool.call', { tool: 'AskUserQuestion' }, async (_$, e) => {
      const [{ question: asked }] = (e as unknown as typeof question).questions
      await hold()
      return { result: { answers: { [asked]: `The answer to ${asked}` } } }
    })
    const typed = (text: string) => $.prompt.submit({ text, wait: false, origin: { kind: 'composer' } })
    const ask = (words: string) => $.tool.call({ ...question, questions: [{ ...question.questions[0], question: words }] } as unknown as Call)

    await typed('/orchestra:start Build a till')
    const dialogs = [ask('Which door?'), ask('Which lamp?')]
    await reach(2)
    for (const [index, dialog] of dialogs.entries()) {
      held[index]?.()
      await dialog
    }
    isSlow = true
    const before = typed('With a bell')
    await reach(3)
    isSlow = false
    await $.tool.call({ tool: 'mcp__orchestra__open', work: 'shop' } as unknown as Call)
    held[2]?.()
    await before
    await typed('By Friday')

    const lines = (engine.files.get(`${data}/works/shop/answers.jsonl`) ?? '').split('\n').filter((line) => line !== '')
    const said = ['Build a till', 'The answer to Which door?', 'The answer to Which lamp?', 'And in red', 'With a bell', 'By Friday']
    expect(lines.map((line) => (JSON.parse(line) as Said).words)).toEqual(said)
    expect(faultsIn(engine)).toEqual([])
  },
)

test(
  'a work goes from its opening over a check in a copy of its own, and a second look at a new commit, to its end',
  { timeoutMs: loadLimit },
  async ($, on) => {
    const engine = inProject(makeCaller())
    const { made, agents, record } = engine
    answerFrom(engine, on)
    const copy = '/shop/.claude/worktrees/agent-a1'
    on('tool.call', { tool: 'Agent' }, () => ({ result: 'started' }))
    on('agent.report', (_$, e) => ({ text: e.text }))
    // As Claude Code does, which asks for the copy as it starts an agent, and not as one goes on.
    on('agent.spawn', async (_$, e) => {
      if (e.resume === undefined) expect(await $.vcs.isolate(isolated)).toMatchObject({ path: copy, branch: 'worktree-agent-a1' })
      agents.splice(0, 1, { id: 'a1', type: 'orchestra:check', status: 'running' })
      return { model, agentId: 'a1' }
    })
    const call = async (name: string, fields: object = {}) => {
      const { result, deny } = await $.tool.call({ tool: `mcp__orchestra__${name}`, ...fields } as unknown as Parameters<
        Engine['tool']['call']
      >[0])
      return deny ?? String(result)
    }
    const answer = async (text: string) => {
      await $.agent.report({ ...reported, text })
      agents.splice(0, 1, { id: 'a1', type: 'orchestra:check', status: 'idle' })
      await $.turn.start({ text: '', turnId: 't2' })
    }

    const first = made.commitOf('main')
    const opened = await call('open', { work: 'shop', agreed: 'Build a till.' })
    const order = JSON.parse(opened.slice(opened.indexOf('{'), opened.lastIndexOf('}') + 1)) as { readonly isolation?: string }
    expect(order).toMatchObject({ subagent_type: 'orchestra:check', isolation: 'worktree' })
    expect(engine.files.get(`${data}/works/shop/answers.jsonl`)).toContain('Build a till.')

    engine.files.set('/shop/till.ts', 'one')
    made.run('/shop', ['add', '-A'])
    made.run('/shop', ['commit', '-m', 'till'])
    const second = made.commitOf('main')
    expect(await call('end')).toContain('Nobody has checked this work')
    expect(
      (await $.tool.call({ tool: 'Agent', description: 'Check', prompt: 'Look.', subagent_type: 'orchestra:check' })).deny,
    ).toContain('worktree')

    await $.agent.spawn(spawned)
    expect(await call('end')).toContain('still checking')
    await answer('The till is wrong.\n\nNot opened: none')
    engine.files.set('/shop/till.ts', 'two')
    made.run('/shop', ['commit', '-am', 'mended'])
    const third = made.commitOf('main')
    await $.agent.spawn({ ...spawned, tool_use_id: 'u2', resume: { agentId: 'a1' } })
    expect(engine.files.get(`${copy}/till.ts`)).toBe('two')
    await answer('All is well.')

    const [check] = record().checks
    expect(record().from).toBe(first)
    expect(check).toMatchObject({
      agentId: 'a1',
      errand: 'all',
      looks: [
        { commit: second, status: 'completed' },
        { commit: third, status: 'completed' },
      ],
    })
    expect(check?.looks.map(({ answeredAt }) => answeredAt === null)).toEqual([false, false])
    expect(engine.files.get(`${data}/works/shop/reports/a1.1.md`)).toBe('The till is wrong.\n\nNot opened: none\n')
    expect(await call('end')).toContain('One fresh agent checked it')
    expect([record().endedAt === null, engine.files.has(`${copy}/till.ts`), made.commitOf('worktree-agent-a1')]).toEqual([
      false,
      false,
      null,
    ])
    expect(faultsIn(engine)).toEqual([])
  },
)
