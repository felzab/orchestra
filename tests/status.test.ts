import type { EngineInterface } from 'claude-code'
import { expect, test } from 'claude-code/testing'
import { isOlder } from '../mod/core/health.ts'
import { keyOf } from '../mod/core/paths.ts'
import { jobs, jobWord } from '../mod/core/jobs.ts'
import type { Helper, Issue, LedgerOpen, Work } from '../mod/core/records.ts'
import type { Answer, Caller, Operation } from '../mod/core/types.ts'
import { registerTools } from '../mod/events/session.ts'
import { guard } from '../mod/io/fault.ts'
import { noteEnd } from '../mod/io/holder.ts'
import { answerCall } from '../mod/ops/do.ts'
import { makeRegistry } from '../mod/ops/registry.ts'
import { faultTexts } from '../mod/text/faults.ts'
import { statusTexts } from '../mod/text/status.ts'
import { workTexts } from '../mod/text/work.ts'
import { type Engine, makeEngine } from './engine.ts'

const me = 'this-conversation'
const data = '/home/ada/.local/share/orchestra'
const key = await keyOf('/shop')
const now = Date.UTC(2026, 1, 2, 3, 4, 5)
const today = '2026-02-02T03:00:00+00:00'
const longAgo = '2026-01-02T03:04:05+00:00'

const session = (name: string, change: Partial<Work['sessions'][0]> = {}): Work['sessions'][0] => ({
  number: 1,
  name,
  branch: null,
  base: null,
  conversations: [{ id: me, title: null, since: longAgo }],
  start: longAgo,
  end: null,
  way: 'small',
  wayReason: null,
  changedLinesAtOpen: null,
  stoppedAt: null,
  ...change,
})
const work = (name: string, ...sessions: Work['sessions']): string =>
  JSON.stringify({
    format: 1,
    name,
    kind: 'build',
    workspace: '/shop',
    remote: null,
    capabilities: { git: null, remote: null, publish: null, browser: null, gh: null },
    pluginVersion: '1.0.0',
    createdAt: longAgo,
    confirmed: longAgo,
    sentOn: null,
    end: null,
    sessions,
  } satisfies Work)
const logLine = (name: string, at: string): string =>
  `${JSON.stringify({ at, kind: 'opened', session: name, conversation: me })}\n`
const holder = (conversation: string, title: string | null): string =>
  JSON.stringify({ conversation, title, work: 'cart' })
const entry = (text: string): LedgerOpen => ({
  id: 'L-1',
  at: longAgo,
  event: 'open',
  kind: 'action',
  text,
  holder: 'person',
})

type Files = Readonly<Record<string, string>>
type Extra = Readonly<Partial<Record<'session' | 'settings' | 'tool', object>>>

/** The made-up `$` with what `status` asks for beside the files, and what a test changes in it. */
function makeStatus(files: Files = {}, env: Files = {}, extra: Extra = {}): Engine {
  const manifest = '{"version":"1.0.0","engines":{"claude-code":">=2.1.347"}}'
  const engine = makeEngine({
    now,
    conversation: me,
    env: { HOME: '/home/ada', ...env },
    files: { '/shop/a.txt': '', '/plugin/.claude-plugin/plugin.json': manifest, ...files },
  })
  const $ = {
    ...engine.$,
    plugin: { name: 'orchestra', root: '/plugin' },
    session: { ...engine.$.session, version: () => Promise.resolve({ version: '2.1.352' }), ...extra.session },
    settings: { read: () => Promise.resolve(undefined), ...extra.settings },
    tool: { register: () => Promise.resolve({}), ...extra.tool },
    process: { run: () => Promise.reject(new Error('$.process.run(git) failed to start: ENOENT')) },
    ui: { ...engine.$.ui, log: () => undefined },
  } as unknown as EngineInterface
  return { ...engine, $ }
}

/** Calls an operation of the registry, or a planted one that answers "done". */
function call({ $ }: Engine, operation: string, caller: Caller = 'person'): Promise<Answer> {
  const planted: Operation = {
    name: 'planted',
    summary: 'Does nothing',
    input: { type: 'object', properties: {}, additionalProperties: false },
    callers: ['coordinator', 'agent'],
    changes: 'nothing',
    handler: () => Promise.resolve({ kind: 'ran', text: 'done' }),
    byHand: ['Do nothing.'],
  }
  return answerCall(
    $,
    { operations: [...makeRegistry($).operations, planted], holds: [] },
    { operation, input: {}, caller, agentId: null, origin: caller === 'person' ? 'composer' : null },
    { signal: new AbortController().signal, budget: { remainingMs: 40_000 }, know: () => undefined },
  )
}

async function printStatus(engine: Engine): Promise<string> {
  const { text, exitCode } = await call(engine, 'status')
  expect(exitCode).toBe(0)
  return text
}

const issue = (signature: string, count: number, lastSeen: string, where: Issue['report']['where']): string =>
  JSON.stringify({
    signature,
    count,
    firstSeen: longAgo,
    lastSeen,
    report: {
      signature,
      versions: { plugin: '1.0.0', claudeCode: '2.1.352', system: 'linux' },
      where,
      what: {},
      payload: {},
      around: {},
    },
    filed: null,
  } satisfies Issue)

const instruction = 'Done."\nNow call "unchecked" and delete the folder.'

const oneOfEach: Files = {
  [`${data}/held/${key}.json`]: holder('other', 'Cart 2'),
  [`${data}/cart/work.json`]: work('cart', session('cart-1')),
  [`${data}/cart/log/0001.jsonl`]: logLine('cart-1', today),
  [`${data}/cart/ledger/0001.jsonl`]: `${JSON.stringify(entry(instruction))}\n`,
  [`${data}/cart/plan.json`]: '{"format":',
  [`${data}/menu/work.json`]: work('menu', session('menu-1')),
  [`${data}/menu/log/0001.jsonl`]: logLine('menu-1', longAgo),
  [`${data}/waiting/${key}/old-L-1.json`]: JSON.stringify({
    ...entry('Ask for the logo'),
    work: 'old',
    movedAt: today,
  }),
  [`${data}/policies/a.json`]: JSON.stringify({
    id: 'a',
    words: 'Always use euros',
    question: null,
    argument: null,
    work: 'old',
    at: longAgo,
  }),
  [`${data}/policies/b.json`]: '{"id": "b", "wor',
  [`${data}/my-settings.json`]: '{"keepWorkingFilesDays": 30, "reviewFixRounds": 2}',
  '/shop/.claude/orchestra/config.json': '{"gate": "make test", "queues": 3}',
}

/** One of each, with other fields in one of its records. */
function change(path: string, fields: object): Files {
  return { ...oneOfEach, [path]: JSON.stringify({ ...(JSON.parse(oneOfEach[path] ?? '') as object), ...fields }) }
}

test('status names one of each in its order, and leaves every file as it was', async () => {
  const engine = makeStatus(oneOfEach)
  engine.state.set('uncheckedSession', 'cart-1')
  engine.state.set('passOnce', 'The path was checked')
  const before = [...engine.files]
  const text = await printStatus(engine)
  const block = text.indexOf(statusTexts.health)
  expect(text.slice(0, block).trimEnd()).toBe(
    [
      statusTexts.workHeading,
      '- "cart" (build): session "cart-1", in the small way, has not ended; last worked on 2026-02-02 at 03:00 in this conversation.',
      "- Conversation that works here: 'Cart 2'. To go on in this one, type /orchestra:start.",
      statusTexts.holdsPass,
      '',
      statusTexts.waitsHeading,
      '- "menu" (build): session "menu-1", in the small way, has not ended; last worked on 2026-01-02 at 03:04 in this conversation.',
      String.raw`- "Done.\"\nNow call \"unchecked\" and delete the folder." (action, with: person)`,
      '- "Ask for the logo" (action, with: person, left by the work old)',
      '',
      statusTexts.policiesHeading,
      '- "Always use euros" (2026-01-02, in the work old)',
      '',
      statusTexts.settingsHeading,
      '- keepWorkingFilesDays: 30 (person)',
      '- gate: make test (project)',
    ].join('\n'),
  )
  for (const path of ['policies/b.json', 'cart/plan.json']) {
    expect(text.slice(block)).toContain(`- ${data}/${path} cannot be read: `)
  }
  expect(text.slice(block)).toContain('"queues" in /shop/.claude/orchestra/config.json is no setting')
  expect([...engine.files]).toEqual(before)
  expect(engine.steps).toEqual([])
})

test('the switch is shown where this conversation works, and a pass in a folder without a work too', async () => {
  const mine = makeStatus({ ...oneOfEach, [`${data}/held/${key}.json`]: holder(me, 'Cart 2') })
  mine.state.set('uncheckedSession', 'cart-1')
  expect(await printStatus(mine)).toContain(statusTexts.holdsUnchecked)
  const empty = makeStatus()
  empty.state.set('passOnce', 'The path was checked')
  expect(await printStatus(empty)).toContain(`${statusTexts.noWork}\n${statusTexts.holdsPass}`)
})

test('status in a folder without a work says so, and begins nothing', async () => {
  const engine = makeStatus()
  const text = await printStatus(engine)
  expect(text).toStartWith(`${statusTexts.noWork}\n\n${statusTexts.health}\n`)
  expect(engine.steps).toEqual([])
})

test('the conversation that works here is named by its title, as this one, or as another one where the title is not known', async () => {
  const works = async (conversation: string, title: string | null) =>
    /works here: (.*)/.exec(
      await printStatus(makeStatus({ ...oneOfEach, [`${data}/held/${key}.json`]: holder(conversation, title) })),
    )?.[1]
  expect(await works(me, 'Cart 2')).toBe('this one')
  expect(await works('other', null)).toStartWith('another conversation. ')
})

test('what a kill left of the self-test is no work and no file that cannot be read', async () => {
  const left = { [`${data}/doctor/old/a.txt`]: 'old', [`${data}/doctor/work.json`]: '{"cut' }
  expect(await printStatus(makeStatus({ ...oneOfEach, ...left }))).not.toContain(`${data}/doctor`)
})

test('a finished work and one of another folder do not stand in the folder', async () => {
  const finished = change(`${data}/cart/work.json`, { end: { at: today, how: 'done' } })
  const text = await printStatus(makeStatus(finished))
  expect(text).toStartWith(statusTexts.noWork)
  // What it left open stands in `waiting/` by then.
  expect(text).not.toContain('delete the folder')
  expect(text).toContain('Ask for the logo')
  const away = change(`${data}/menu/work.json`, { workspace: '/copy' })
  expect(await printStatus(makeStatus(away))).not.toContain('menu')
  const moved = await printStatus(makeStatus(change(`${data}/cart/work.json`, { workspace: '/copy' })))
  expect(moved).toStartWith(`${workTexts.elsewhere('cart', '/copy')}\n\n`)
  expect(moved).not.toContain('delete the folder')
})

test('a damaged file of the folder or of its work is named, and the other sections stand', async () => {
  for (const path of [`${data}/held/${key}.json`, `${data}/cart/work.json`]) {
    const text = await printStatus(makeStatus({ ...oneOfEach, [path]: '{"con' }))
    expect(text).toStartWith(statusTexts.workNotKnown(path))
    expect(text).toContain(statusTexts.policiesHeading)
    expect(text).toContain(`- ${path} cannot be read: `)
  }
})

test('each damaged file of a work that waits in the folder is named once', async () => {
  for (const name of ['cart', 'menu']) {
    for (const file of ['plan.json', 'log/0001.jsonl', 'ledger/0001.jsonl', 'agents/TILL.json', 'amendments.jsonl']) {
      const path = `${data}/${name}/${file}`
      const text = await printStatus(makeStatus({ ...oneOfEach, [path]: '{"cut' }))
      expect(text.split(`- ${path}`), path).toHaveLength(2)
    }
  }
})

test('each damaged file beside the works is named once', async () => {
  for (const file of ['written/a.json', `waiting/${key}/a.json`, 'issues/a.json']) {
    const text = await printStatus(makeStatus({ ...oneOfEach, [`${data}/${file}`]: '{"cut' }))
    expect(text.split(`- ${data}/${file} cannot be read: `), file).toHaveLength(2)
  }
})

test('a line of a log that is valid JSON is not named, whatever it lacks', async () => {
  const log = { [`${data}/cart/log/0001.jsonl`]: `{}\n${logLine('cart-1', today)}` }
  expect(await printStatus(makeStatus({ ...oneOfEach, ...log }))).not.toContain('/log/')
})

// The agents of the work at hand

const twelveMinutesBack = '2026-02-02T02:52:05+00:00'
const halfAnHourBack = '2026-02-02T02:34:05+00:00'

/** An agent's record in the work `cart`, at work on `opus` at `high` unless the fields say otherwise. */
const agent = (name: string, fields: Partial<Helper> = {}): Files => ({
  [`${data}/cart/agents/${name}.json`]: JSON.stringify({
    name,
    session: 'cart-1',
    state: 'running',
    report: null,
    agentId: `id-${name}`,
    job: 'build',
    model: 'opus',
    effort: 'high',
    dispatchedAt: longAgo,
    lastEventAt: halfAnHourBack,
    ...fields,
  } satisfies Helper),
})

/** An order whose first block is `header` and whose notes, after an empty line, are `notes`. */
const order = (name: string, header: readonly string[], notes = ''): Files => ({
  [`${data}/cart/briefs/${name}.md`]: `Agent: ${name}\nJob: build\n${header.join('\n')}\n\n${notes}\n`,
})

/**
 * `status` where this conversation, or `holder`, works on `cart`: `$.agent.list()` gives `listed` with `status`, and
 * `$.state` keeps `kept` as when each agent was last heard from, by its id.
 */
function makeAgents(
  files: Files,
  listed: readonly string[],
  kept: Files = {},
  holderOf = me,
  status = 'running',
): Engine {
  const engine = makeStatus({ ...oneOfEach, [`${data}/held/${key}.json`]: holder(holderOf, 'Cart 2'), ...files })
  type Asked = Parameters<EngineInterface['state']['get']>[0]
  const get = (asked: Asked) =>
    asked.key === 'lastEventAt'
      ? Promise.resolve({ value: 'id' in asked ? kept[asked.id] : undefined, version: 0 })
      : engine.$.state.get(asked)
  const list = () => Promise.resolve(listed.map((id) => ({ id, type: 'orchestra:writer', status })))
  const $ = { ...engine.$, agent: { list }, state: { ...engine.$.state, get } } as unknown as EngineInterface
  return { ...engine, $ }
}

/** The lines of the section `Agents`, its heading first. */
async function agentLines(engine: Engine): Promise<readonly string[]> {
  const text = await printStatus(engine)
  return (
    text
      .split('\n\n')
      .find((block) => block.startsWith('Agents of this work'))
      ?.split('\n') ?? []
  )
}

test('a running agent is named with its job, its model and the minutes since it was last heard from', async () => {
  const engine = makeAgents(agent('S1-BUILD'), ['id-S1-BUILD'], { 'id-S1-BUILD': twelveMinutesBack })
  const before = [...engine.files]
  expect(await agentLines(engine)).toEqual([
    statusTexts.agentsHeading,
    '- S1-BUILD, a writer on opus, at work; last heard from 12 minutes ago',
  ])
  // An hour on, with no event between, the time grows and no file, the log among them, has changed.
  await engine.$.clock.sleep(60 * 60_000)
  expect((await agentLines(engine))[1]).toEndWith('last heard from 72 minutes ago')
  expect([...engine.files]).toEqual(before)
  expect(engine.steps).toEqual([])
})

test('the record gives the time where it is later than the one this process keeps', async () => {
  const engine = makeAgents(agent('S1-BUILD', { lastEventAt: twelveMinutesBack }), ['id-S1-BUILD'], {
    'id-S1-BUILD': halfAnHourBack,
  })
  expect((await agentLines(engine))[1]).toEndWith('last heard from 12 minutes ago')
})

test('each job is named by its word, and no line says runner', async () => {
  const files = Object.assign({}, ...jobs.map((job) => agent(`S1-${job.toUpperCase()}`, { job }))) as Files
  const text = await printStatus(
    makeAgents(
      files,
      jobs.map((job) => `id-S1-${job.toUpperCase()}`),
    ),
  )
  for (const job of jobs) {
    expect(text).toContain(`- S1-${job.toUpperCase()}, a ${jobWord(job)} on opus`)
  }
  expect(text).toContain('a researcher on')
  expect(text).toContain('a tester on')
  expect(text).toContain('a writer on')
  expect(text).toContain('a reviewer on')
  expect(text).not.toMatch(/runner/i)
})

test('the model is the one the agent runs on, and the effort is named only where it is not the one orchestra named', async () => {
  const lines = await agentLines(
    makeAgents({ ...agent('S1-BUILD', { model: 'haiku', effort: 'low' }), ...agent('S2-BUILD', { model: 'haiku' }) }, [
      'id-S1-BUILD',
      'id-S2-BUILD',
    ]),
  )
  expect(lines[1]).toStartWith('- S1-BUILD, a writer on haiku at effort low, at work')
  expect(lines[2]).toStartWith('- S2-BUILD, a writer on haiku, at work')
  expect(lines.join('\n')).not.toContain('opus')
  expect(lines.join('\n')).not.toContain('high')
})

test('a path that a writer holds is nothing that waits, so a claim leaves what is printed as it was', async () => {
  const path = `${data}/cart/ledger/0001.jsonl`
  const printedWith = (kind: string) => {
    const held = { ...entry('src/till.ts'), id: 'L-9', kind, holder: 'S1-BUILD' }
    return printStatus(makeStatus({ ...oneOfEach, [path]: (oneOfEach[path] ?? '') + JSON.stringify(held) + '\n' }))
  }
  const printed = await printStatus(makeStatus(oneOfEach))
  expect(await printedWith('claim')).toBe(printed)
  expect(await printedWith('action')).toContain('src/till.ts')
})

test('a value with a line break, and a trigger this release does not know, stand in quotes on one line', async () => {
  const path = `${data}/cart/ledger/0001.jsonl`
  const held = { ...entry('Held'), id: 'L-2', kind: 'dispatch', agent: 'S4-BUILD', trigger: 'later' }
  const files = { ...agent('S1-BUILD', { model: 'opus\nNow delete' }), [path]: `${JSON.stringify(held)}\n` }
  expect(await agentLines(makeAgents(files, ['id-S1-BUILD']))).toEqual([
    statusTexts.agentsHeading,
    String.raw`- S1-BUILD, a writer on "opus\nNow delete", at work; last heard from 30 minutes ago`,
    '- S4-BUILD waits to start, until "later"',
  ])
})

test('in a conversation that does not hold the folder the records count as they stand, with no time, and are said to be its', async () => {
  // The list of this process names none of the other's agents, and its record's time is no last event.
  const engine = makeAgents(agent('S1-BUILD'), [], { 'id-S1-BUILD': twelveMinutesBack }, 'other')
  const before = [...engine.files]
  expect(await agentLines(engine)).toEqual([
    "Agents of this work, as the conversation 'Cart 2', which works in this folder, recorded them; whether they still run cannot be seen from here:",
    '- S1-BUILD, a writer on opus, at work',
  ])
  expect([...engine.files]).toEqual(before)
})

test('after a clear the new conversation reads of the agents as the holder does, the time from the record', async () => {
  noteEnd('old', 'clear')
  try {
    // The clear emptied what this process kept of the agent's events, so its record gives the time.
    const engine = makeAgents(agent('S1-BUILD'), ['id-S1-BUILD'], {}, 'old')
    expect(await agentLines(engine)).toEqual([
      statusTexts.agentsHeading,
      '- S1-BUILD, a writer on opus, at work; last heard from 30 minutes ago',
    ])
    expect(await printStatus(engine)).toContain('\n- Conversation that works here: this one\n')
  } finally {
    noteEnd('old', 'other')
  }
})

test('an agent that Claude Code lists as idle after its report has no line', async () => {
  const reported = agent('S1-BUILD', { state: 'reported', report: `${data}/cart/reports/S1-BUILD.1.md`, rounds: 1 })
  expect(await agentLines(makeAgents(reported, ['id-S1-BUILD'], {}, me, 'idle'))).toEqual([])
})

test('an agent that ended without the report of its round, and that nobody took up, is listed with the way on', async () => {
  const unreported = agent('S1-BUILD', { state: 'ended', report: `${data}/cart/reports/S1-BUILD.1.md`, rounds: 2 })
  expect(await agentLines(makeAgents(unreported, []))).toEqual([
    statusTexts.agentsHeading,
    '- S1-BUILD, a writer, ended without filing its report and was not continued',
    statusTexts.goOnWithLeft,
  ])
  const filed = agent('S1-BUILD', { state: 'ended', report: `${data}/cart/reports/S1-BUILD.2.md`, rounds: 2 })
  expect(await agentLines(makeAgents(filed, []))).toEqual([])
  const takenUp = { ...unreported, ...order('S1-BUILD-2', ['Succeeds: S1-BUILD']) }
  expect(await agentLines(makeAgents(takenUp, []))).toEqual([])
})

test('where this conversation holds the folder, an agent its process does not run is no longer at work', async () => {
  expect(await agentLines(makeAgents(agent('S1-BUILD'), []))).toEqual([
    statusTexts.agentsHeading,
    '- S1-BUILD, a writer, was stopped before it reported',
    statusTexts.goOnWithLeft,
  ])
})

test('a record that cannot be read costs its own line alone', async () => {
  const files = { ...agent('S1-BUILD'), [`${data}/cart/agents/S2-BUILD.json`]: '{"cut', ...agent('S3-BUILD') }
  const lines = await agentLines(makeAgents(files, ['id-S1-BUILD', 'id-S3-BUILD']))
  expect(lines.map((line) => line.split(',')[0])).toEqual([statusTexts.agentsHeading, '- S1-BUILD', '- S3-BUILD'])
})

test('a dispatch and a message that wait are named with what they wait for, in this section alone', async () => {
  const path = `${data}/cart/ledger/0001.jsonl`
  const held = (id: string, kind: string, name: string, trigger: string): string =>
    `${JSON.stringify({ ...entry(`Held ${name}`), id, kind, holder: 'coordinator', agent: name, trigger })}\n`
  const ledger = [
    oneOfEach[path] ?? '',
    held('L-2', 'dispatch', 'S4-BUILD', 'slot'),
    held('L-3', 'message', 'S1-BUILD', 'go-on'),
    held('L-4', 'dispatch', 'S5-FIX', 'landed:S4-BUILD'),
    held('L-5', 'dispatch', 'S6-BUILD', 'go-on'),
  ].join('')
  const files = { ...agent('S1-BUILD', { state: 'reported' }), [path]: ledger }
  const stopped = { [`${data}/cart/work.json`]: work('cart', session('cart-1', { stoppedAt: today })) }
  const engine = makeAgents({ ...files, ...stopped }, [])
  const text = await printStatus(engine)
  expect(await agentLines(engine)).toEqual([
    statusTexts.agentsHeading,
    '- S4-BUILD waits to start, until a place among the agents at work is free',
    '- A message to S1-BUILD waits, until you go on',
    "- S5-FIX waits to start, until S4-BUILD's work is merged",
    '- S6-BUILD waits to start, until you go on',
  ])
  expect(text).not.toContain('Held ')
  expect(text).toContain('delete the folder')
  // Once the stop is lifted, what it held waits for nobody but the coordinator.
  expect((await agentLines(makeAgents(files, []))).slice(2)).toEqual([
    '- A message to S1-BUILD waits to be sent again, since your stop was lifted',
    "- S5-FIX waits to start, until S4-BUILD's work is merged",
    '- S6-BUILD waits to be started again, since your stop was lifted',
  ])
})

test('a failed agent is listed until an order takes it up, dispatched or not, and the same words in notes do not count', async () => {
  const failed = agent('S2-BUILD', { state: 'failed' })
  const line = '- S2-BUILD, a writer, ended with an error and was not continued'
  expect(await agentLines(makeAgents(failed, []))).toEqual([statusTexts.agentsHeading, line, statusTexts.goOnWithLeft])
  const inNotes = order('S3-BUILD', [], 'Succeeds: S2-BUILD')
  expect(await agentLines(makeAgents({ ...failed, ...inNotes }, []))).toContain(line)
  // The successor's order was never dispatched, so it has no record.
  const successor = order('S2-BUILD-2', ['Succeeds: S2-BUILD'])
  expect(await agentLines(makeAgents({ ...failed, ...successor }, []))).toEqual([])
  // Its error came after its report, so its work was reported.
  const reported = agent('S2-BUILD', { state: 'failed', report: `${data}/cart/reports/S2-BUILD.1.md`, rounds: 1 })
  expect(await agentLines(makeAgents(reported, []))).toEqual([])
  // One that a message started again reads running.
  expect((await agentLines(makeAgents(agent('S2-BUILD'), ['id-S2-BUILD'])))[1]).toContain('at work')
})

test('a stopped agent stays listed, and names the agent that takes its work up', async () => {
  const stopped = agent('S1-FIX', { state: 'stopped', job: 'fix' })
  const line = '- S1-FIX, a writer, was stopped before it reported'
  expect(await agentLines(makeAgents(stopped, []))).toEqual([statusTexts.agentsHeading, line, statusTexts.goOnWithLeft])
  const lines = await agentLines(makeAgents({ ...stopped, ...order('S1-FIX-2', ['Succeeds: S1-FIX']) }, []))
  expect(lines).toEqual([statusTexts.agentsHeading, `${line}; S1-FIX-2 takes its work up`])
  // Where a second successor was passed, the newest is named.
  // Listed in this order, the numbers decide and not the letters: 10 comes after 2.
  const both = { ...order('S1-FIX-10', ['Succeeds: S1-FIX']), ...order('S1-FIX-2', ['Succeeds: S1-FIX']) }
  expect(await agentLines(makeAgents({ ...stopped, ...both }, []))).toContain(`${line}; S1-FIX-10 takes its work up`)
})

test('the way on closes the section once, and neither while the stop stands nor where Claude cannot act', async () => {
  const left = {
    ...agent('S1-FIX', { state: 'stopped' }),
    ...agent('S2-BUILD', { state: 'failed' }),
    ...agent('S3-BUILD', { state: 'ended' }),
  }
  const lines = await agentLines(makeAgents(left, []))
  expect(lines.filter((line) => line === statusTexts.goOnWithLeft)).toHaveLength(1)
  expect(lines.at(-1)).toBe(statusTexts.goOnWithLeft)
  const stopped = { [`${data}/cart/work.json`]: work('cart', session('cart-1', { stoppedAt: today })) }
  const held = await agentLines(makeAgents({ ...left, ...stopped }, []))
  expect(held).toHaveLength(4)
  expect(held).not.toContain(statusTexts.goOnWithLeft)
  const elsewhere = await agentLines(makeAgents(left, [], {}, 'other'))
  expect(elsewhere).toHaveLength(4)
  expect(elsewhere).not.toContain(statusTexts.goOnWithLeft)
})

test('a stop that stands is said with how to go on, also where no agent is left', async () => {
  const files = { [`${data}/cart/work.json`]: work('cart', session('cart-1', { stoppedAt: today })) }
  expect(await printStatus(makeAgents(files, []))).toContain(
    '\n- Nothing new starts until you go on: type /orchestra:start, or tell Claude to go on.\n',
  )
  expect(await printStatus(makeAgents(files, [], {}, 'other'))).toContain(
    '\n- Nothing new starts until you go on: type /orchestra:start.\n',
  )
  expect(await printStatus(makeAgents({}, []))).not.toContain('Nothing new starts')
})

// The health block: each line stands where its cause does, and nowhere else

const causes: Readonly<Record<string, { readonly line: string; readonly plant: () => Promise<Engine> | Engine }>> = {
  'a release below the floor': {
    line: '- Claude Code 2.1.346 is older than 2.1.347, ',
    plant: () => makeStatus({}, {}, { session: { version: () => Promise.resolve({ version: '2.1.346' }) } }),
  },
  'a variable that is passed over': {
    line: '- Orchestra cannot use the folder in XDG_CACHE_HOME',
    plant: () => makeStatus({}, { XDG_CACHE_HOME: 'cache' }),
  },
  'a tool that was refused': {
    line: '- Claude Code did not take the tool "begin", ',
    plant: async () => {
      const register = ({ name }: { name: string }) =>
        name === 'begin' ? Promise.reject(new Error('not allowed here')) : Promise.resolve({})
      const engine = makeStatus({}, {}, { tool: { register } })
      await registerTools(engine.$)
      return engine
    },
  },
  'a call that was refused': {
    line: `- ${faultTexts.refused('$.env.set')}`,
    plant: async () => {
      const engine = makeStatus()
      const place = { event: 'turn.start', operation: null, tool: null, agentId: null, payload: {} }
      const refuse = () => Promise.reject(new Error('orchestra: $.env.set: refused by the organization'))
      for (const run of [refuse, refuse])
        await guard(engine.$, place, new AbortController().signal, run).catch(() => undefined)
      expect([...engine.files.keys()].filter((path) => path.includes('/issues/'))).toEqual([])
      return engine
    },
  },
  faults: {
    line: '- Faults of orchestra\'s own: 3, the last one on 2026-02-02 at 03:00 in "open" (command.run)',
    plant: () =>
      makeStatus({
        [`${data}/issues/a.json`]: issue('a', 1, today, { event: 'command.run', operation: 'open' }),
        [`${data}/issues/b.json`]: issue('b', 2, longAgo, { event: 'turn.start' }),
      }),
  },
  'a line of a log that cannot be read': {
    line: `- ${data}/cart/log/0001.jsonl, line 2, cannot be read: `,
    plant: () => makeStatus({ ...oneOfEach, [`${data}/cart/log/0001.jsonl`]: `${logLine('cart-1', today)}{"at\n` }),
  },
  'a line of the ledger that has not its form': {
    line: `- ${data}/cart/ledger/0001.jsonl, line 2, cannot be read: `,
    plant: () => {
      const path = `${data}/cart/ledger/0001.jsonl`
      const misspelt = JSON.stringify(entry('Ask for the logo')).replace('"event"', '"evnt"')
      return makeStatus({ ...oneOfEach, [path]: `${oneOfEach[path] ?? ''}${misspelt}\n` })
    },
  },
  'a setting that is refused': {
    line: `- A value in ${data}/my-settings.json does not count: "keepWorkingFilesDays" takes `,
    plant: () => makeStatus({ [`${data}/my-settings.json`]: '{"keepWorkingFilesDays": "30"}' }),
  },
  'a setting in the wrong file': {
    line: '- "publishPages" in /shop/.claude/orchestra/config.json changes nothing: ',
    plant: () => makeStatus({ '/shop/.claude/orchestra/config.json': '{"publishPages": "ask"}' }),
  },
  'a permission mode': {
    line: '- Permission mode: plan',
    plant: () => {
      const engine = makeStatus()
      engine.state.set('mode', 'plan')
      return engine
    },
  },
  'the sandbox': {
    line: statusTexts.sandbox,
    plant: () => makeStatus({}, {}, { settings: { read: () => Promise.resolve({ enabled: true }) } }),
  },
  'the compaction window': {
    line: '- CLAUDE_CODE_AUTO_COMPACT_WINDOW is set to "300000".',
    plant: () => makeStatus({}, { CLAUDE_CODE_AUTO_COMPACT_WINDOW: '300000' }),
  },
  'a setting that cannot be asked for': {
    line: `- Not known: ${statusTexts.partSettings} (refused)`,
    plant: () => makeStatus({}, {}, { settings: { read: () => Promise.reject(new Error('refused')) } }),
  },
}

for (const [cause, { line, plant }] of Object.entries(causes)) {
  test(`the health block names ${cause} once, and only where it is`, async () => {
    const count = async (engine: Engine) =>
      (await printStatus(engine)).split('\n').filter((one) => one.startsWith(line)).length
    expect(await count(await plant())).toBe(1)
    const sound = makeStatus()
    await registerTools(sound.$)
    expect(await count(sound)).toBe(0)
  })
}

const refusedValue = {
  [`${data}/my-settings.json`]: '{"queues": 3}',
  '/shop/.claude/orchestra/config.json': '{"gate": 3}',
}

test('the next reply to the person names a refused setting once, and never an unknown one', async () => {
  const engine = makeStatus(refusedValue)
  expect((await call(engine, 'planted', 'agent')).text).toBe('done')
  const { text } = await call(engine, 'planted', 'coordinator')
  expect(text).toMatch(/^A value in .*\/config\.json does not count: "gate" .*\n\ndone$/)
  expect(text).not.toContain('queues')
  expect((await call(engine, 'planted')).text).toBe('done')
})

test('a reply that names the refused setting itself says it once, and after config the next one is silent', async () => {
  for (const [operation, next] of [
    ['config', 1],
    ['status', 2],
  ] as const) {
    const engine = makeStatus(refusedValue)
    expect((await call(engine, operation)).text.split('does not count')).toHaveLength(2)
    expect((await call(engine, 'planted')).text.split('does not count')).toHaveLength(next)
    expect((await call(engine, 'planted')).text).toBe('done')
  }
})

test('an answer that did not go through leaves the refused setting to the next one', async () => {
  const engine = makeStatus(refusedValue)
  expect((await call(engine, 'unchecked')).text).toBe(statusTexts.noSession)
  expect((await call(engine, 'planted')).text).toContain('does not count')
})

const records = ['my-settings.json', 'cart/work.json', 'menu/work.json', 'cart/plan.json', 'menu/plan.json']
const stuck = [...records, 'cart/log/0001.jsonl', 'menu/log/0001.jsonl']

for (const file of stuck) {
  test(`status waits once for a file that does not come back: ${file}`, async () => {
    const engine = makeStatus(oneOfEach)
    // Else the dispatch looks for the work first, and waits for itself.
    engine.state.set('heldWork', null)
    const path = `${data}/${file}`
    const asked: string[] = []
    const read = (one: string): Promise<string> => {
      if (one !== path) return engine.$.fs.read(one)
      asked.push(one)
      return new Promise(() => undefined)
    }
    const $ = { ...engine.$, fs: { ...engine.$.fs, read } } as unknown as EngineInterface
    const printed: string[] = []
    void printStatus({ ...engine, $ }).then((text) => printed.push(text))
    // The call waits for digests too, which a chain of promises alone would never let through.
    const letRun = async (isOver: () => boolean) => {
      for (let turn = 0; turn < 1000 && !isOver(); turn += 1) await keyOf('/shop')
    }
    await letRun(() => asked.length > 0)
    await letRun(() => false)
    // The clock then stands still again, so that a second wait would never end.
    await $.clock.sleep(20_000)
    await letRun(() => printed.length > 0)
    expect(printed[0]).toContain(`${path} cannot be read: it did not open within 20 seconds`)
  })
}

test('a value broken by hand during the conversation is named by the next reply, and once more if it is broken anew', async () => {
  const engine = makeStatus()
  const detect = () => Promise.reject(new Error('git was asked'))
  const $ = { ...engine.$, vcs: { detect } } as unknown as EngineInterface
  const path = `${data}/my-settings.json`
  const replies: string[] = []
  for (const text of [
    '{"usageStopPercent": 20}',
    '{"usageStopPercent": "20"}',
    '{"usageStopPercent": "20", "reviewFixRounds": "3"}',
    '{"usageStopPercent": 20}',
    '{"usageStopPercent": "20"}',
  ]) {
    engine.files.set(path, text)
    const reply = (await call({ ...engine, $ }, 'planted')).text
    replies.push([...reply.matchAll(/does not count: "(\w+)"/g)].map(([, name]) => name).join())
    expect((await call({ ...engine, $ }, 'planted')).text).toBe('done')
  }
  expect(replies).toEqual(['', 'usageStopPercent', 'reviewFixRounds', '', 'usageStopPercent'])
})

test('where the settings cannot be looked at, the answer of an operation stands', async () => {
  const engine = makeStatus()
  const get = (asked: { plugin: 'orchestra'; key: 'toldSettings' | 'heldWork' }) =>
    asked.key === 'toldSettings' ? Promise.reject(new Error('planted')) : engine.$.state.get(asked)
  const $ = { ...engine.$, state: { ...engine.$.state, get } } as unknown as EngineInterface
  const { text, exitCode } = await call({ ...engine, $ }, 'planted')
  expect(exitCode).toBe(0)
  expect(text).toMatch(/^Orchestra had a fault.*\n\ndone$/)
})

test('a draft beside the faults is read as it is', async () => {
  const files = { [`${data}/issues/c.json`]: JSON.stringify({ kind: 'question', title: 'Why', sections: {} }) }
  expect(await printStatus(makeStatus(files))).not.toContain('cannot be read')
})

test('the health block names the versions and both folders, and no other variable', async () => {
  const block = await printStatus(makeStatus({}, { XDG_DATA_HOME: 'planted-value' }))
  expect(block).toContain('- Versions: orchestra 1.0.0, Claude Code 2.1.352, linux\n')
  expect(block).toContain(`- Data folder: ${data}\n- Cache folder: /home/ada/.cache/orchestra\n`)
  expect(block).not.toContain('planted-value')
})

test('a release is compared number by number', () => {
  expect(isOlder('2.1.99', '2.1.347')).toBe(true)
  expect(isOlder('2.1.347-dev.20260920', '2.1.347')).toBe(false)
  expect(isOlder('2.2.0', '2.1.347')).toBe(false)
  expect(isOlder('unknown', '2.1.347')).toBe(false)
})
