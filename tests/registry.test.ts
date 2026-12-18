import type { EngineInterface, ToolCallInput } from 'claude-code'
import { expect, test } from 'claude-code/testing'
import { StepFailed } from '../mod/core/fault.ts'
import { keyOf } from '../mod/core/paths.ts'
import type { Work } from '../mod/core/records.ts'
import type { Answer, Caller, Hold, JsonObject, Operation, Outcome, Refusal, Touch } from '../mod/core/types.ts'
import { findHeldWork, lastWorkOf, makeScope, refusedTools, registerTools } from '../mod/events/session.ts'
import { answerCommand } from '../mod/events/command.ts'
import { answerTool } from '../mod/events/tool.ts'
import { beginTurn } from '../mod/events/turn.ts'
import { forget } from '../mod/io/store.ts'
import { answerCall, answerTyped, type Incoming, type Run } from '../mod/ops/do.ts'
import { changesOf, exitCodes, hasTool, makeRegistry, mayCall, type Registry } from '../mod/ops/registry.ts'
import { printSections, toolOf } from '../mod/ops/sections.ts'
import { commandStrings } from '../mod/text/commands.ts'
import { faultTexts } from '../mod/text/faults.ts'
import { type Engine, type Given, makeEngine } from './engine.ts'

const callers: readonly Caller[] = ['coordinator', 'agent', 'person']
const me = 'this-conversation'
const data = '/home/ada/.local/share/orchestra'
const held = `${data}/held/${await keyOf('/shop')}.json`

/** The made-up engine with the calls the operations make beside files, clock and state. */
function makeCaller(given: Given = {}, refuses: Readonly<Record<string, string>> = {}) {
  const engine = makeEngine({
    conversation: me,
    env: { HOME: '/home/ada' },
    ...given,
    files: { '/shop/a.txt': '', ...given.files },
  })
  const tools: Record<string, unknown>[] = []
  // The store keeps the open segment of a log in the module, where the test before may have left one.
  forget(`${data}/shop`)
  const $ = {
    ...engine.$,
    session: { ...engine.$.session, root: () => Promise.resolve('/shop') },
    vcs: { detect: () => Promise.resolve(null) },
    process: { run: () => Promise.reject(new Error('$.process.run(git) failed to start: ENOENT')) },
    tool: {
      register: (spec: { name: string }) => {
        const reason = refuses[spec.name]
        if (reason !== undefined) return Promise.reject(new Error(reason))
        tools.push(spec)
        return Promise.resolve({ tool: toolOf(spec.name), dispose: () => Promise.resolve() })
      },
    },
  } as unknown as EngineInterface
  return { ...engine, $, tools }
}

const run: Run = {
  signal: new AbortController().signal,
  budget: { remainingMs: 40_000 },
  know: () => undefined,
}

const planted = (handler: Operation['handler'], changes: Operation['changes'] = 'nothing'): Operation => ({
  name: 'planted',
  summary: 'Does what the test says',
  input: { type: 'object', properties: {}, additionalProperties: false },
  callers: ['coordinator', 'agent'],
  changes,
  handler,
  byHand: ['Do the first thing.', 'Then do the second.'],
})

const answering = (outcome: Outcome): Operation => planted(() => Promise.resolve(outcome))
const ran = answering({ kind: 'ran', text: 'done' })
const done: Answer = { text: 'done', exitCode: 0 }

const callOf = (operation: string, caller: Caller, input: JsonObject = {}): Incoming => ({
  operation,
  input,
  caller,
  agentId: caller === 'agent' ? 'a0000000000000001' : null,
  origin: caller === 'person' ? 'composer' : null,
})

/** Calls a planted operation, with planted holds, as the coordinator does unless another caller is named. */
const call = (
  { $ }: Pick<Engine, '$'>,
  operation: Operation,
  holds: readonly Hold[] = [],
  caller: Caller = 'coordinator',
): Promise<Answer> => answerCall($, { operations: [operation], holds }, callOf(operation.name, caller), run)

/** The same engine on a disk that takes no file whose path holds `part`. */
const onFullDisk = (engine: ReturnType<typeof makeCaller>, part: string): ReturnType<typeof makeCaller> => {
  const write = (path: string, text: string): Promise<unknown> =>
    path.includes(part) ? Promise.reject(new Error('ENOSPC: no space left')) : engine.$.fs.write(path, text)
  return { ...engine, $: { ...engine.$, fs: { ...engine.$.fs, write } } as unknown as EngineInterface }
}

const faultsIn = ({ files }: Pick<Engine, 'files'>) => [...files.keys()].filter((path) => path.includes('/issues/'))

/** The kinds of the log's lines. */
const logged = ({ files }: Pick<Engine, 'files'>): string[] =>
  [...files]
    .flatMap(([path, text]) => (path.includes('/log/') ? text.trim().split('\n') : []))
    .map((line) => (JSON.parse(line) as { kind: string }).kind)

// The list

/** What is wrong with a list of operations: a name that is no kebab-case or stands twice, and an empty field. */
function faultsOf(operations: readonly Operation[]): string[] {
  const names = operations.map(({ name }) => name)
  return operations.flatMap((operation, index) => [
    ...(/^[a-z]+(-[a-z]+)*$/.test(operation.name) ? [] : [`"${operation.name}" is no name`]),
    ...(names.indexOf(operation.name) === index ? [] : [`"${operation.name}" stands twice`]),
    ...(['summary', 'changes'] as const)
      .filter((field) => operation[field] === '')
      .map((field) => `"${operation.name}" has no ${field}`),
    ...(operation.callers.length === 0 ? [`"${operation.name}" has no callers`] : []),
    ...(operation.byHand.length === 0 || operation.byHand.includes('') ? [`"${operation.name}" has no byHand`] : []),
  ])
}

test('each operation stands once in the registry, with every field', () => {
  const { operations } = makeRegistry(makeCaller().$)
  expect(operations.length).toBeGreaterThan(0)
  expect(faultsOf(operations)).toEqual([])
  const status = operations.filter(({ name }) => name === 'status')
  expect(faultsOf([...operations, ...status])).toEqual(['"status" stands twice'])
  expect(faultsOf([{ ...ran, byHand: [] }])).toEqual(['"planted" has no byHand'])
})

test('each operation touches and is called by what the design says', () => {
  const { operations } = makeRegistry(makeCaller().$)
  const table = operations.map((one) => [one.name, changesOf(one, {}), one.callers, hasTool(one)])
  expect(table).toEqual([
    ['begin', 'outside the work', ['coordinator'], true],
    ['open', 'the work', ['coordinator'], true],
    ['status', 'nothing', ['coordinator'], true],
    ['doctor', 'nothing', ['coordinator'], true],
    ['config', 'nothing', ['coordinator'], true],
    ['override', 'the work', ['coordinator'], true],
    ['unchecked', 'the work', ['person'], false],
    ['checked', 'the work', ['person'], false],
  ])
})

// Who calls

/** checks/payloads/windows/tool.call.Read.main.json and tool.call.Read.agent.json, with a tool of orchestra's. */
const fromCoordinator = { tool: toolOf('status'), tool_use_id: 'toolu_example0005' } as ToolCallInput
const fromAgent = { ...fromCoordinator, tool_use_id: 'toolu_example0017', agentId: 'a0000000000000003' }

test('an agent is refused what the coordinator may call', async () => {
  const engine = makeCaller()
  const { deny = '' } = (await answerTool(engine.$, fromAgent, run)) ?? {}
  expect(deny).toMatch(/"status".*message the coordinator/)
  expect(engine.steps).toEqual([])
})

test('the coordinator is refused what the person alone may call', async () => {
  const unchecked = { ...fromCoordinator, tool: toolOf('unchecked') } as ToolCallInput
  const { deny = '' } = (await answerTool(makeCaller().$, unchecked, run)) ?? {}
  expect(deny).toContain('The person can type /orchestra:do unchecked.')
})

test('the person may call what the coordinator may, and not what an agent may', () => {
  const may = (...allowed: Caller[]) => callers.filter((caller) => mayCall({ ...ran, callers: allowed }, caller))
  expect(may('coordinator')).toEqual(['coordinator', 'person'])
  expect(may('person')).toEqual(['person'])
  expect(may('agent')).toEqual(['agent'])
})

test('a handler learns who called and what was given', async () => {
  const seen: unknown[] = []
  const operation = planted(({ caller, agentId, origin, isTyped }) => {
    seen.push([caller, agentId, origin, isTyped])
    return Promise.resolve({ kind: 'ran', text: '' })
  })
  for (const caller of callers) await call(makeCaller(), operation, [], caller)
  expect(seen).toEqual([
    ['coordinator', null, null, false],
    ['agent', 'a0000000000000001', null, false],
    ['person', null, 'composer', true],
  ])
})

test('while its coordinator sets out, a conversation counts no call of its agents as typed', async () => {
  const seen: unknown[] = []
  const operation = planted(({ caller, isTyped }) => {
    seen.push([caller, isTyped])
    return Promise.resolve({ kind: 'ran', text: '' })
  })
  const engine = makeCaller()
  engine.state.set('typedStart', { page: 'start', turnId: 'the-first', wasHolder: false })
  await call(engine, operation, [], 'coordinator')
  await call(engine, operation, [], 'agent')
  expect(seen).toEqual([
    ['coordinator', true],
    ['agent', false],
  ])
})

test('a conversation stays in its folder where a shell or an agent stands in another', async () => {
  const places: string[] = []
  const operation = planted(({ place }) => {
    places.push(place.workspace)
    return Promise.resolve({ kind: 'ran', text: '' })
  })
  await call(makeCaller({ cwd: '/shop/notes', files: { '/shop/notes/b.txt': '' } }), operation)
  expect(places).toEqual(['/shop'])
})

// What a refusal says

const refusals: readonly Refusal[] = [true, false].flatMap((isPassable) =>
  [null, '/orchestra:start'].map((instead) => ({ reason: 'The week is used up.', instead, isPassable })),
)

test('each refusal names the operation and its reason, and says what its reader can do', () => {
  for (const refusal of refusals) {
    const [toCoordinator = '', toAgent = '', toPerson = ''] = callers.map((caller) =>
      commandStrings.refused('land', refusal, caller),
    )
    for (const text of [toCoordinator, toAgent, toPerson])
      expect(text).toStartWith('Orchestra refused "land". The week')
    expect(toAgent).toContain('message the coordinator')
    expect(toAgent).not.toMatch(/override|unchecked/)
    if (refusal.instead !== null) expect(toPerson).toEndWith('Type /orchestra:start instead.')
    if (!refusal.isPassable) expect(toCoordinator + toPerson).not.toContain('override')
    if (refusal.instead !== null) expect(toCoordinator).toContain('The person can type /orchestra:start.')
    if (refusal.isPassable) expect(toCoordinator).toContain('call "override"')
    if (refusal.isPassable && refusal.instead === null) expect(toPerson).toContain('type /orchestra:do override')
  }
})

// The tools

test('each tool is registered by name, and one that is refused costs only itself', async () => {
  // The words of docs/platform.md, D2.
  const begin = 'orchestra: $.tool.register: allowedMcpServers (managed): plugins outside policy may not add tools'
  const engine = makeCaller({}, { begin })
  await registerTools(engine.$)
  expect(engine.tools.map(({ name }) => name)).toEqual(['open', 'status', 'doctor', 'config', 'override'])
  // Claude Code lists a tool by its name alone as long as nothing is said of it.
  expect(engine.tools.filter((spec) => 'isDeferred' in spec)).toEqual([])
  expect(refusedTools()).toEqual([{ operation: 'begin', reason: begin }])
  // What is kept there `status` would print as well.
  expect(engine.state.get('refusedCalls')).toBeUndefined()
  expect(faultsIn(engine)).toEqual([])
})

test('a tool that Claude Code does not take for a mistake of ours is a fault as well', async () => {
  const open = 'orchestra: $.tool.register: inputSchema.type must be "object" (host check)'
  const engine = makeCaller({}, { open })
  await registerTools(engine.$)
  expect(engine.tools).toHaveLength(5)
  expect(refusedTools()).toEqual([{ operation: 'open', reason: open }])
  expect(faultsIn(engine)).toHaveLength(1)
  expect(shownIn(engine)[0]).toStartWith('Orchestra had a fault of its own in "open".')
})

// The exit codes

test('each outcome has its exit code', async () => {
  const refusal = { reason: 'No', instead: null, isPassable: false } as const
  const outcomes: Outcome[] = [
    { kind: 'ran', text: 'yes' },
    { kind: 'failed', text: 'no' },
    { kind: 'refused', refusal },
  ]
  const operations = [...outcomes.map(answering), { ...ran, findMisfit: () => 'the two exclude each other' }]
  const answers = await Promise.all(operations.map((operation) => call(makeCaller(), operation)))
  expect(answers.map(({ exitCode }) => exitCode)).toEqual([0, 1, 1, 2])
  expect(answers[3]?.text).toBe('"planted" did not run, and nothing was changed: the two exclude each other.')
  expect(exitCodes).toEqual({ ran: 0, failed: 1, refused: 1, malformed: 2 })
})

test('a tool answers with the text, also where another plugin gives the words that consent to it', async () => {
  const given = { ...fromCoordinator, tool: toolOf('config'), consent: 'Typed /go' } as ToolCallInput
  const { result } = (await answerTool(makeCaller().$, given, run)) ?? {}
  expect(result).toContain('usageStopPercent')
})

test('a tool of another server is left to it', async () => {
  const unknown = { ...fromCoordinator, tool: toolOf('no-such-operation') } as ToolCallInput
  // A server a person connected may bear the name too, and its tools are its own.
  expect(await answerTool(makeCaller().$, unknown, run)).toBeNull()
})

// The fields

const recorded: Work = {
  format: 1,
  name: 'shop',
  kind: 'build',
  workspace: '/shop',
  remote: null,
  capabilities: { git: null, remote: null, publish: null, browser: null, gh: null, ci: null },
  pluginVersion: '1.0.0',
  createdAt: '2026-01-02T03:04:05+00:00',
  confirmed: '2026-01-02T03:04:05+00:00',
  copiedFrom: null,
  sentOn: null,
  end: null,
  sessions: [
    {
      number: 1,
      name: 'shop-1',
      branch: null,
      base: null,
      conversations: [{ id: 'other', title: 'shop-1', since: '2026-01-02T03:04:05+00:00' }],
      start: '2026-01-02T03:04:05+00:00',
      end: null,
      account: null,
      way: 'full',
      wayReason: null,
      changedLinesAtOpen: null,
      unchecked: false,
    },
  ],
}

/** A folder in which a conversation works whose session has no end. */
const worked = (conversation: string, change: Partial<Work['sessions'][0]> = {}): Given => ({
  files: {
    [held]: JSON.stringify({ conversation, title: 'shop-1', work: 'shop' }),
    [`${data}/shop/work.json`]: JSON.stringify({
      ...recorded,
      sessions: recorded.sessions.map((session) => ({ ...session, ...change })),
    }),
  },
})

test('a call with a wrong field changes nothing and ends with 2', async () => {
  const { operations } = makeRegistry(makeCaller().$)
  for (const { name, input } of operations) {
    const right: JsonObject = name === 'open' ? { work: 'shop' } : name === 'override' ? { reason: 'why' } : {}
    const wrong: [string, JsonObject][] = [['no-such-field', { ...right, 'no-such-field': 1 }]]
    for (const field of Object.keys(input.properties)) wrong.push([field, { ...right, [field]: 7 }])
    for (const field of input.required ?? []) wrong.push([field, {}])
    for (const [field, given] of wrong) {
      const engine = makeCaller(worked('other'))
      const before = [...engine.files]
      const answer = await answerCall(engine.$, makeRegistry(engine.$), callOf(name, 'person', given), run)
      expect(answer.exitCode, `${name} with ${JSON.stringify(given)}`).toBe(2)
      expect(answer.text).toContain(`"${field}"`)
      expect([...engine.files]).toEqual(before)
    }
  }
})

test('the fields are looked at before the caller and before the folder', async () => {
  const beside = makeCaller(worked('other'))
  const script = { ...callOf('open', 'person'), origin: 'sdk' }
  expect((await answerCall(beside.$, makeRegistry(beside.$), script, run)).exitCode).toBe(2)
  const agent = await answerCall(beside.$, makeRegistry(beside.$), callOf('open', 'agent'), run)
  expect(agent.exitCode).toBe(2)
})

test("fields that do not go together take nobody's folder, whoever calls", async () => {
  const beside = worked('other', { end: '2026-01-02T03:04:05+00:00' })
  for (const caller of callers) {
    for (const [name, input] of [
      ['open', { work: 'shop' }],
      ['begin', { work: 'shop', new: true }],
    ] as const) {
      const engine = makeCaller(beside)
      const before = [...engine.files]
      const answer = await answerCall(engine.$, makeRegistry(engine.$), callOf(name, caller, input), run)
      expect(answer.exitCode, `${name} by ${caller}`).toBe(2)
      expect([...engine.files]).toEqual(before)
    }
  }
})

test("a change of settings that cannot be made takes nobody's folder", async () => {
  const engine = makeCaller(worked('other', { end: '2026-01-02T03:04:05+00:00' }))
  const before = [...engine.files]
  const input = { set: { gate: 'pnpm gate', usageStopPercent: 95 } }
  const { text, exitCode } = await answerCall(engine.$, makeRegistry(engine.$), callOf('config', 'person', input), run)
  expect(exitCode).toBe(1)
  expect(text).toEndWith('Nothing was changed.')
  expect([...engine.files]).toEqual(before)
})

// The folder

const changing = (changes: Touch) => planted(() => Promise.resolve({ kind: 'ran', text: 'done' }), changes)

test('only a call that changes the work takes the folder', async () => {
  const conversationAfter = async (changes: Touch) => {
    const engine = makeCaller(worked('other', { end: '2026-01-02T03:04:05+00:00' }))
    const { text, exitCode } = await call(engine, changing(changes), [], 'person')
    expect(exitCode).toBe(0)
    expect(text).toEndWith('done')
    return (JSON.parse(engine.files.get(held) ?? '') as { conversation: string }).conversation
  }
  expect(await conversationAfter('the work')).toBe(me)
  expect(await conversationAfter('outside the work')).toBe('other')
  expect(await conversationAfter("the person's values")).toBe('other')
  expect(await conversationAfter('nothing')).toBe('other')
})

test('the log says once that a conversation went on with the work', async () => {
  const engine = makeCaller(worked('other', { end: '2026-01-02T03:04:05+00:00' }))
  await call(engine, changing('the work'), [], 'person')
  await call(engine, changing('the work'), [], 'person')
  expect(logged(engine)).toEqual(['wentOn'])
})

test('a call does not run where another program holds the file that names the conversation', async () => {
  const engine = makeCaller(worked('other', { end: '2026-01-02T03:04:05+00:00' }))
  engine.holdFile(held, 'EPERM', 10_000)
  const { text, exitCode } = await call(engine, changing('the work'), [], 'person')
  expect(exitCode).toBe(1)
  expect(text).toBe(`"planted" did not run: another program holds ${held}. Try again in a moment.`)
})

test('the waits for a held file fit into the time Claude Code gives the call', async () => {
  for (const remainingMs of [10_000, 40_000]) {
    const engine = makeCaller(worked('other', { end: '2026-01-02T03:04:05+00:00' }))
    engine.holdFile(held, 'EPERM', 10_000)
    const start = await engine.$.clock.now()
    const registry = { operations: [changing('the work')], holds: [] }
    const answer = await answerCall(engine.$, registry, callOf('planted', 'person'), {
      ...run,
      budget: { remainingMs },
    })
    expect(answer.text).toContain(`another program holds ${held}`)
    expect((await engine.$.clock.now()) - start).toBeLessThan(remainingMs * 0.8)
  }
})

test('a script is declined beside a session without an end, for the work and for a value of the person', async () => {
  const script = { ...callOf('planted', 'person'), origin: 'sdk' }
  for (const changes of ['the work', "the person's values"] as const) {
    const engine = makeCaller(worked('other'))
    const before = [...engine.files]
    const registry: Registry = { operations: [changing(changes)], holds: [] }
    const answer = await answerCall(engine.$, registry, script, run)
    expect(answer.exitCode).toBe(1)
    expect(answer.text).toContain("'shop-1' is working on this")
    expect([...engine.files]).toEqual(before)
  }
})

test('a script that changes a value of the person never takes the folder', async () => {
  const engine = makeCaller(worked('other', { end: '2026-01-02T03:04:05+00:00' }))
  const registry: Registry = { operations: [changing("the person's values")], holds: [] }
  const answer = await answerCall(engine.$, registry, { ...callOf('planted', 'person'), origin: 'sdk' }, run)
  // Nor is it said that the other conversation steps back, since it keeps the folder.
  expect(answer).toEqual({ text: 'done', exitCode: 0 })
  expect(engine.files.get(held)).toContain('"other"')
})

// A result too long to show

test('a long result goes whole into a file, and the answer holds its path and its beginning', async () => {
  const text = `first line\n${'x'.repeat(59_988)}\n`
  const engine = makeCaller()
  const answer = await call(engine, answering({ kind: 'ran', text }))
  expect(answer.text.length).toBeLessThan(50_000)
  expect(answer.text).toContain('first line')
  const [path = ''] = [...engine.files.keys()].filter((file) => file.includes('/results/'))
  expect(path).toMatch(/\/orchestra\/results\/planted-20260102T030405Z-[0-9a-f]{8}\.txt$/)
  expect(answer.text).toContain(path)
  expect(engine.files.get(path)).toBe(text)
  // Another call in the same second leaves it as it is.
  await call(engine, answering({ kind: 'ran', text: 'y'.repeat(60_000) }))
  expect(engine.files.get(path)).toBe(text)
})

test('a long result whose file cannot be written is no failure of the operation', async () => {
  const engine = onFullDisk(makeCaller(), '/results/')
  const answer = await call(engine, answering({ kind: 'ran', text: `first line\n${'x'.repeat(60_000)}` }))
  expect(answer.exitCode).toBe(0)
  expect(answer.text).toStartWith(`${commandStrings.longResultNotKept}\n\nfirst line`)
  expect(answer.text.length).toBeLessThan(50_000)
  expect(faultsIn(engine)).toHaveLength(1)
})

test('a result under the limit is given whole', async () => {
  const text = 'x'.repeat(49_999)
  expect(await call(makeCaller(), answering({ kind: 'ran', text }))).toEqual({ text, exitCode: 0 })
})

// A fault

test('an operation that breaks names its step, prints its recipe and is recorded once', async () => {
  const engine = makeCaller()
  const broken = planted(() => Promise.reject(new StepFailed('write work.json', new Error('a secret path'))))
  const { text, exitCode } = await call(engine, broken)
  expect(exitCode).toBe(1)
  expect(text).toStartWith('"planted" did not finish. Orchestra had a fault of its own in "planted".')
  expect(text).toContain('It broke at this step: write work.json.')
  expect(text).toEndWith('1. Do the first thing.\n2. Then do the second.')
  expect(text).not.toContain('a secret path')
  expect(faultsIn(engine)).toHaveLength(1)
})

/** What the person is shown beside the answers. */
const shownIn = ({ logged }: Pick<Engine, 'logged'>) =>
  logged.filter(({ to }) => to === 'transcript').map(({ text }) => text)

test('a call that Claude Code refuses orchestra says that its operation did not finish', async () => {
  const refused = planted(() => Promise.reject(new Error('orchestra: $.process.run: refused by a rule')))
  const { text } = await call(makeCaller(), refused, [], 'person')
  expect(text).toStartWith('"planted" did not finish. Claude Code did not carry out $.process.run for orchestra.\n')
})

test('what breaks before the operation begins names its step too', async () => {
  const homeless = makeCaller({ env: {} })
  expect((await call(homeless, ran)).text).toContain("It broke at this step: find orchestra's folders.")
  const beside = makeCaller(worked('other', { end: '2026-01-02T03:04:05+00:00' }))
  const full = onFullDisk(beside, '/held/')
  expect((await call(full, changing('the work'), [], 'person')).text).toContain('at this step: take the folder.')
})

test('the person hears once of a fault in a call whose answer goes to a model', async () => {
  for (const caller of callers) {
    const engine = makeCaller()
    const breaks = planted(broken)
    for (let round = 0; round < 2; round += 1) await call(engine, breaks, [], caller)
    expect(shownIn(engine), caller).toHaveLength(caller === 'person' ? 0 : 1)
  }
  const withHold = makeCaller()
  await call(withHold, ran, [{ name: 'broken hold', ask: broken }])
  expect(shownIn(withHold)).toHaveLength(1)
  const withPart = makeCaller()
  const prints = planted(async (asked) => {
    const text = await printSections(withPart.$, asked, 'planted', [{ name: 'broken part', lines: broken }])
    return { kind: 'ran', text }
  })
  await call(withPart, prints)
  expect(shownIn(withPart)).toHaveLength(1)
})

test('a call that Claude Code has given up on is no fault, wherever it broke', async () => {
  for (const where of ['handler', 'part', 'hold']) {
    const engine = makeCaller()
    const stop = new AbortController()
    const breaks = (): Promise<never> => {
      stop.abort()
      return broken()
    }
    const operation = planted(async (asked) => {
      if (where === 'handler') await breaks()
      if (where === 'part') await printSections(engine.$, asked, 'planted', [{ name: 'part', lines: breaks }])
      return { kind: 'ran', text: 'done' }
    })
    const registry = { operations: [operation], holds: where === 'hold' ? [{ name: 'hold', ask: breaks }] : [] }
    const given = { ...run, signal: stop.signal }
    const answer = await answerCall(engine.$, registry, callOf('planted', 'coordinator'), given)
    expect(answer, where).toEqual({ text: faultTexts.stopped, exitCode: 1 })
    expect([faultsIn(engine), shownIn(engine)], where).toEqual([[], []])
  }
})

test('a call that was stopped before it took the folder does not say that somebody else took it', async () => {
  const engine = makeCaller(worked('other', { end: '2026-01-02T03:04:05+00:00' }))
  const registry = { operations: [changing('the work')], holds: [] }
  const given = { ...run, signal: AbortSignal.abort() }
  const answer = await answerCall(engine.$, registry, callOf('planted', 'person'), given)
  expect(answer).toEqual({ text: faultTexts.stopped, exitCode: 1 })
})

test('a refusal prints no recipe and is no fault, whoever refuses', async () => {
  const engine = makeCaller(worked('other'))
  const refusal = { reason: 'The name is taken.', instead: null, isPassable: false } as const
  const { text } = await call(engine, answering({ kind: 'refused', refusal }))
  expect(text).toBe('Orchestra refused "planted". The name is taken.')
  const others = [
    await call(engine, ran, [holding(false)]),
    await call(engine, { ...ran, callers: ['person'] }),
    await call(engine, changing('the work')),
  ]
  for (const answer of others) {
    expect(answer.exitCode).toBe(1)
    expect(answer.text).toStartWith('Orchestra refused "planted".')
    expect(answer.text).not.toContain('Do the first thing.')
  }
  expect(faultsIn(engine)).toEqual([])
})

test('a log that cannot be written takes nothing from a call', async () => {
  const typed = async (given: Given, state: readonly [string, unknown][], operation: Operation, holds: Hold[] = []) => {
    const engine = onFullDisk(makeCaller(given), '/log/')
    for (const [key, value] of state) engine.state.set(key, value)
    const { text, exitCode } = await call(engine, operation, holds, 'person')
    // The answer does not hold the fault, so the person is shown it beside it.
    expect([exitCode, shownIn(engine).length, faultsIn(engine).length]).toEqual([exitCode, 1, 1])
    return { text, exitCode }
  }
  const refusal = await typed(worked(me), [], ran, [holding(false)])
  expect(refusal).toEqual({ text: 'Orchestra refused "planted". The week is used up.', exitCode: 1 })
  const agreed = [['passOnce', { reason: 'the person agreed' }]] as const
  expect(await typed(worked(me), [...agreed] as [string, unknown][], ran, [holding(true)])).toEqual(done)
  const unchecked: [string, unknown][] = [['heldWork', 'shop']]
  expect(await typed(worked(me, { unchecked: true }), unchecked, ran, [holding(true)])).toEqual(done)
  const taken = await typed(worked('other', { end: '2026-01-02T03:04:05+00:00' }), [], changing('the work'))
  expect(taken.exitCode).toBe(0)
  expect(taken.text).toEndWith('done')
})

test('whoever takes the folder is told so, though the call then breaks', async () => {
  const beside = worked('other', { end: '2026-01-02T03:04:05+00:00' })
  const breaks = makeCaller(beside)
  const broke = await call(breaks, planted(broken, 'the work'), [], 'person')
  expect(broke.exitCode).toBe(1)
  expect(broke.text).toStartWith("'shop' was last worked on in 'shop-1'")
  expect(broke.text).toEndWith('2. Then do the second.')

  // The folder's file is written first, and then the record of the work.
  const full = onFullDisk(makeCaller(beside), '/shop/work.json')
  const path = `${data}/shop/work.json`
  const sentOn = { reason: 'copy', at: recorded.createdAt }
  full.files.set(path, JSON.stringify({ ...(JSON.parse(full.files.get(path) ?? '') as Work), sentOn }))
  const untaken = await call(full, changing('the work'), [], 'person')
  expect(full.files.get(held)).toContain(me)
  expect(untaken.exitCode).toBe(1)
  expect(untaken.text).toStartWith("'shop' was last worked on in 'shop-1'")
  expect(logged(full)).toContain('wentOn')
})

// Holds and sections

const holding = (isPassable: boolean): Hold => ({
  name: 'planted hold',
  ask: () => Promise.resolve({ reason: 'The week is used up.', instead: null, isPassable }),
})
const broken = (): Promise<never> => Promise.reject(new Error('planted'))

test('a hold refuses a call, and one that breaks is skipped with a line', async () => {
  expect((await call(makeCaller(), ran, [holding(false)])).exitCode).toBe(1)
  const engine = makeCaller()
  const { text, exitCode } = await call(engine, ran, [{ name: 'broken hold', ask: broken }])
  expect(exitCode).toBe(0)
  expect(text).toStartWith('The check "broken hold" broke and was skipped.')
  expect(text).toEndWith('done')
  expect(faultsIn(engine)).toHaveLength(1)
})

test('override passes the next refusal of the coordinator once, and none of an agent', async () => {
  const engine = makeCaller(worked(me))
  engine.state.set('passOnce', { reason: 'the person agreed' })
  const codes: number[] = []
  for (const [caller, isPassable] of [
    ['agent', true],
    ['coordinator', false],
    ['coordinator', true],
    ['coordinator', true],
  ] as const) {
    codes.push((await call(engine, ran, [holding(isPassable)], caller)).exitCode)
  }
  expect(codes).toEqual([1, 1, 0, 1])
  expect(logged(engine)).toEqual(['refused', 'refused', 'overridden', 'refused'])
})

test('one override passes every hold of a call, and none is used up for a call that stays refused', async () => {
  const engine = makeCaller(worked(me))
  const passOnce = { reason: 'the person agreed' }
  engine.state.set('passOnce', passOnce)
  const other: Hold = {
    name: 'another hold',
    ask: () => Promise.resolve({ reason: 'The folder is shut.', instead: null, isPassable: false }),
  }
  const { text } = await call(engine, ran, [holding(true), other])
  expect(text).toContain('The folder is shut.')
  expect(engine.state.get('passOnce')).toEqual(passOnce)
  expect(logged(engine)).toEqual(['refused'])
  expect(await call(engine, ran, [holding(true), holding(true)])).toEqual(done)
  expect(engine.state.get('passOnce')).toBeNull()
  expect(logged(engine)).toEqual(['refused', 'overridden', 'overridden'])
})

test('an unchecked session passes each refusal that may be passed, and no other', async () => {
  const engine = makeCaller(worked(me, { unchecked: true }))
  engine.state.set('heldWork', 'shop')
  expect((await call(engine, ran, [holding(true)])).exitCode).toBe(0)
  expect((await call(engine, ran, [holding(true)], 'agent')).exitCode).toBe(0)
  expect((await call(engine, ran, [holding(false)])).exitCode).toBe(1)
})

test('sections are printed in their order, and one that breaks leaves the others', async () => {
  const engine = makeCaller()
  const scope = await makeScope(engine.$, run)
  const section = (name: string, ...lines: string[]) => ({ name, lines: () => Promise.resolve(lines) })
  const text = await printSections(engine.$, { ...scope, ...callOf('status', 'person'), isTyped: true }, 'status', [
    section('first', 'one', 'two'),
    section('silent'),
    { name: 'broken', lines: broken },
    section('last', 'three'),
  ])
  const [first, left = '', last] = text.split('\n\n')
  expect([first, last]).toEqual(['one\ntwo', 'three'])
  expect(left).toStartWith('The part "broken" broke and is left out.')
  expect(faultsIn(engine)).toHaveLength(1)
})

// What is typed

test('the operations and the fields of one are listed', async () => {
  const { $ } = makeCaller()
  const list = await answerTyped($, makeRegistry($), '', 'composer', run)
  expect(list.exitCode).toBe(0)
  expect(list.text).toContain('- status: Prints where the work stands')
  const fields = await answerTyped($, makeRegistry($), 'override ?', 'composer', run)
  expect(fields.exitCode).toBe(0)
  expect(fields.text).toContain('- reason (required): a text')
  const { text } = await answerTyped($, makeRegistry($), 'config ?', 'composer', run)
  expect(text).toContain('- set: an object, typed as JSON in single quotes. ')
})

test('a quote that is never closed ends the call with 2 and the place of the mistake', async () => {
  const engine = makeCaller()
  const before = [...engine.files]
  const { text, exitCode } = await answerTyped(engine.$, makeRegistry(engine.$), 'open work="shop', 'composer', run)
  expect(exitCode).toBe(2)
  expect(text).toMatch(/"open" did not run.*"work" is never closed \(character \d+ after/)
  expect([...engine.files]).toEqual(before)
})

test('a page of its own counts the place of a mistake in its own words', async () => {
  const { $ } = makeCaller()
  const typed = { command: 'orchestra:status', origin: { kind: 'composer' as const } }
  const presentation = { isFullscreen: false, columns: 80 }
  const answer = await answerCommand($, { ...typed, presentation, args: 'shop' }, run)
  expect(answer?.text).toContain('(character 1 after /orchestra:status: shop)')
})

test('a page of setting out counts from the turn it begins, where the person typed it', async () => {
  const start = (kind: 'composer' | 'sdk') => ({
    command: 'orchestra:start',
    args: '',
    origin: { kind },
    presentation: { isFullscreen: false, columns: 80 },
  })
  const engine = makeCaller()
  expect(await answerCommand(engine.$, start('composer'), run)).toBeNull()
  await beginTurn(engine.$, { text: '', turnId: 'an-agent', agentId: 'a0000000000000001' }, run)
  expect(engine.state.get('typedStart')).toMatchObject({ page: 'start', turnId: null })
  await beginTurn(engine.$, { text: '', turnId: 'the-first' }, run)
  expect(engine.state.get('typedStart')).toMatchObject({ page: 'start', turnId: 'the-first' })

  const script = makeCaller()
  await answerCommand(script.$, start('sdk'), run)
  expect([script.state.get('offered'), script.state.get('typedStart')]).toEqual([true, undefined])
})

// The work a conversation holds

test('the work a conversation went on with last is found at the start, and its tools are offered', async () => {
  const since = (name: string, id: string, at: string): Work => ({
    ...recorded,
    name,
    sessions: recorded.sessions.map((one) => ({ ...one, conversations: [{ id, title: null, since: at }] })),
  })
  const works = [
    since('old', me, '2026-01-02T03:04:05+00:00'),
    since('newest', 'other', '2026-03-02T03:04:05+00:00'),
    // Later than `old`, though its text sorts before it.
    since('new', me, '2026-01-02T01:04:05-05:00'),
  ]
  expect(lastWorkOf(works, me)?.name).toBe('new')
  expect(lastWorkOf(works, 'nobody')).toBeNull()

  // The folder's file names `shop`, to which this conversation went back after it had begun `new`.
  const mine = { conversations: [{ id: me, title: null, since: '2025-01-02T03:04:05+00:00' }] }
  const engine = makeCaller(worked(me, mine))
  engine.files.set(`${data}/new/work.json`, JSON.stringify(works[2]))
  await findHeldWork(engine.$, await makeScope(engine.$, run))
  expect([engine.state.get('heldWork'), engine.state.get('offered')]).toEqual(['shop', true])

  const plain = makeCaller(worked('other'))
  await findHeldWork(plain.$, await makeScope(plain.$, run))
  expect([plain.state.get('heldWork'), plain.state.get('offered')]).toEqual([null, undefined])
})
