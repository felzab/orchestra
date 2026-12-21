import type { EngineInterface } from 'claude-code'
import { expect, test } from 'claude-code/testing'
import { describeFault, refusedCallIn, StepFailed } from '../mod/core/fault.ts'
import type { Asked, FaultPlace } from '../mod/core/fault.ts'
import type { Issue } from '../mod/core/records.ts'
import type { Scope } from '../mod/core/types.ts'
import { afterFault, guard, recordFault } from '../mod/io/fault.ts'
import { writeText } from '../mod/io/store.ts'
import { faultTexts } from '../mod/text/faults.ts'
import { makeEngine } from './engine.ts'

const data = '/home/ada/.local/share/orchestra'
/** The signal of a handler that Claude Code has not given up on. */
const whole = new AbortController().signal

const event: FaultPlace = { event: 'turn.start', operation: null, tool: null, agentId: null, payload: { index: 1 } }
const versions = { plugin: '1.0.0', claudeCode: '2.1.352', system: 'linux 6.6' }
const nothingAsked: Asked = { agentType: null, permissionMode: null }

const describe = (error: unknown, place: Partial<FaultPlace> = {}, asked = nothingAsked) =>
  describeFault(error, { ...event, agentId: asked.agentType === null ? null : 'a1', ...place }, asked, versions, {})

/** An error as Claude Code throws one for a call of its own: without a frame of the plugin's. */
function refusal(text: string): Error {
  const error = new Error(`orchestra: ${text}`)
  error.name = 'HooksError'
  error.stack = `HooksError: ${error.message}\n    at err (evalmachine.<anonymous>:14:15)`
  return error
}

function thrownAt(place: 'here' | 'there', message = 'x'): Error {
  try {
    if (place === 'here') throw new Error(message)
    throw new Error(message)
  } catch (error) {
    return error as Error
  }
}

/** The made-up `$` with what a fault asks for beside the files and the state, and the lines it showed. */
function makeFaultEngine(files: Readonly<Record<string, string>> = {}) {
  const manifest = { '/plugin/.claude-plugin/plugin.json': '{"version":"1.0.0"}' }
  const engine = makeEngine({ env: { HOME: '/home/ada' }, files: { ...manifest, ...files } })
  const shown: string[] = []
  const started: string[] = []
  engine.state.set('mode', 'plan')
  const $ = {
    ...engine.$,
    plugin: { name: 'orchestra', root: '/plugin' },
    session: { ...engine.$.session, version: () => Promise.resolve({ version: '2.1.352' }) },
    process: {
      run: ([program = '']: readonly string[]) => {
        started.push(program)
        return Promise.resolve({ exitCode: 0, stdout: '6.6.87-ada-laptop\n', stderr: '' })
      },
    },
    agent: { list: () => Promise.resolve([{ id: 'a1', type: 'orchestra:writer' }]) },
    ui: {
      ...engine.$.ui,
      log: (text: string, { to }: { to: string }) => {
        if (to === 'transcript') shown.push(text)
      },
    },
  } as unknown as EngineInterface
  const issues = () => [...engine.files].filter(([path]) => path.startsWith(`${data}/issues/`))
  return { ...engine, $, shown, started, issues, issue: () => JSON.parse(issues()[0]?.[1] ?? 'null') as Issue }
}

function makeScope(signal = new AbortController().signal): Scope {
  const roots = { data, cache: '/home/ada/.cache/orchestra', passedOver: [] }
  const place = { conversation: 'this-conversation', workspace: '/shop', workspaceKey: '0123456789abcdef', roots }
  return { place, signal, patience: { msLeft: 30_000 }, whatBars: () => Promise.resolve(null) }
}

// What a fault holds

test("an agent of orchestra's that Claude Code's list leaves out is named by the type its spawn noted", async () => {
  const noted = {
    agentId: 'a1',
    workspace: '/shop',
    work: 'shop',
    name: 'S1-PROOF',
    type: 'orchestra:runner',
    session: 'shop-1',
    conversation: 'c1',
    dispatchedAt: '2026-01-02T03:04:05+00:00',
  }
  const engine = makeFaultEngine({ [`${data}/started/a1.json`]: JSON.stringify(noted) })
  const $ = { ...engine.$, agent: { list: () => Promise.resolve([]) } } as unknown as EngineInterface
  await expect(guard($, { ...event, agentId: 'a1' }, whole, () => Promise.reject(new Error('x')))).rejects.toThrow('x')
  expect(engine.issue().report.where).toMatchObject({ agent: 'orchestra:runner' })
})

test('a fault holds no path, no name and no key of anybody, wherever they stood', async () => {
  const planted = ['/home/ada/secret-shop', 'Ada Lovelace', 'sk-planted-0123456789']
  const all = planted.join(' ')
  const args = { command: all, [all]: all, nested: { [all]: all } }
  const errors = [
    new Error(all),
    new Error(all, { cause: all }),
    new StepFailed('write the request', new Error(all)),
    refusal(`$.fs.read(${all}) failed: ENOENT`),
    refusal(`$.process.run(${all}) failed to start: ENOENT: Command '${all}' not found`),
    new SyntaxError(`JSON Parse error: Unexpected identifier "${all}"`),
    new Error(`x\n    at ${all} ([source:1]:2:3)\n    at Ada ([source:1]:2:3)`),
    { name: all, message: all, stack: all },
    all,
  ]
  const asked = { agentType: 'Ada Lovelace', permissionMode: 'plan' }
  for (const error of errors) {
    const report = JSON.stringify([
      await describe(error, { tool: 'mcp__Ada Lovelace__x', payload: { tool: all, ...args, input: args } }, asked),
      await describe(error, { tool: 'mcp__Ada Lovelace__x', payload: { tool: all, [planted[2] ?? '']: 1 } }, asked),
      await describe(error, { tool: 'mcp__orchestra__open', payload: { [all]: all } }, asked),
    ])
    for (const value of [...planted, 'Ada']) expect(report.includes(value)).toBe(false)
  }
})

test('a fault says where it came up, and calls by its name only what is public', async () => {
  const where = async (tool: string | null, agentType: string | null) =>
    (await describe(new Error('x'), { tool, operation: null }, { agentType, permissionMode: 'plan' })).where
  expect(await where('mcp__orchestra__open', 'orchestra:writer')).toEqual({
    event: 'turn.start',
    tool: 'mcp__orchestra__open',
    agent: 'orchestra:writer',
    permissionMode: 'plan',
  })
  expect(await where('mcp__ledger__pay', 'ledger:clerk')).toEqual({
    event: 'turn.start',
    tool: 'another tool',
    agent: 'another agent',
    permissionMode: 'plan',
  })
  expect((await describe(new Error('x'), { operation: 'open' })).where).toEqual({
    event: 'turn.start',
    operation: 'open',
  })
})

test('the fields of a payload are told by name and type, and those of another tool are not', async () => {
  const shape = async (tool: string | null, payload: unknown) =>
    (await describe(new Error('x'), { tool, payload })).payload
  const typed = { tool: 'x', tool_use_id: 't', agentId: 'a', invoice: 3, lines: [] }
  expect(await shape(null, { index: 0, origin: { kind: 'sdk' }, tools: [1], gone: null })).toEqual({
    index: 'number',
    origin: 'object',
    tools: 'array',
    gone: 'null',
  })
  expect(await shape('mcp__ledger__pay', typed)).toEqual({
    tool: 'string',
    tool_use_id: 'string',
    agentId: 'string',
    input: 'an object',
  })
})

test('a message outside the list stays out and its class stays, and one on the list loses its values', async () => {
  const what = async (error: unknown) => {
    const { class: name, message } = (await describe(error)).what
    return [name, message]
  }
  expect(await what(new RangeError('a planted text'))).toEqual(['RangeError', undefined])
  expect(await what(new StepFailed('write work.json', new TypeError('planted')))).toEqual(['TypeError', undefined])
  expect(await what(refusal('$.fs.read(/a) failed: b) failed: ENOENT'))).toEqual([
    'HooksError',
    '$.fs.read(...) failed: ENOENT',
  ])
  expect(await what(refusal('session.redact: takes { text } (a string) (host check)'))).toEqual([
    'HooksError',
    '$.session.redact: a wrong argument',
  ])
  expect(await what('a planted text')).toEqual(['string', undefined])
  expect(await what(refusal('$.session.usage: did not answer within 10000ms'))).toEqual([
    'HooksError',
    '$.session.usage: no answer',
  ])
  // Real throws, since only they show that the list still has the engine's own words.
  const thrownBy = (run: () => void): unknown => {
    try {
      run()
      return null
    } catch (error) {
      return error
    }
  }
  const none = JSON.parse('{}') as { planted: () => void; deeper: { planted: () => void } }
  const ofNothing = thrownBy(() => {
    none.deeper.planted()
  })
  expect(await what(ofNothing)).toEqual(['TypeError', 'undefined is not an object'])
  const uncallable = thrownBy(() => {
    none.planted()
  })
  expect(await what(uncallable)).toEqual(['TypeError', 'is not a function'])
  const cut = thrownBy(() => {
    JSON.parse('{"planted')
  })
  expect(await what(cut)).toEqual(['SyntaxError', 'JSON Parse error'])
})

test('two throws at one place share a signature, and at two places they do not', async () => {
  const signature = async (error: unknown, name = 'turn.start') => (await describe(error, { event: name })).signature
  const one = await signature(thrownAt('here', 'one'))
  expect(one).toMatch(/^[0-9a-f]{12}$/)
  expect(await signature(thrownAt('here', 'two\n    at x ([source:1]:2:3)'))).toBe(one)
  expect(await signature(thrownAt('there', 'one'))).not.toBe(one)
  // Claude Code numbers the files anew in each run, in the order in which they come up in a stack.
  const renumbered = thrownAt('here')
  renumbered.stack = renumbered.stack?.replace(/\[source:\d+\]/g, '[source:99]') ?? ''
  expect(await signature(renumbered)).toBe(one)
  expect(await signature(thrownAt('here', 'one'), 'session.end')).not.toBe(one)
  expect(await signature(Object.assign(thrownAt('here'), { name: 'PlantedError' }))).not.toBe(one)
})

test('a failed call has the place of the step it broke, or else its own name', async () => {
  const read = refusal('$.fs.read(/a) failed: ENOENT')
  const signature = async (error: unknown) => (await describe(error)).signature
  const [frame = ''] = (await describe(new StepFailed('read the plan', read))).what.frames as string[]
  // The function is this test's own arrow function, which has no name.
  expect(frame).toMatch(/^<anonymous>:\d+$/)
  expect((await describe(read)).what.frames).toEqual([])
  expect(await signature(refusal('$.fs.read(/b) failed: ENOENT'))).toBe(await signature(read))
  expect(await signature(refusal('$.fs.list(/a) failed: ENOENT'))).not.toBe(await signature(read))
})

test('two steps of one operation that fail alike leave two files, and each names its step', async () => {
  const { $, issues } = makeFaultEngine()
  const steps = ['write the request', 'write the record of the work']
  for (const step of steps) {
    const full = refusal('$.fs.write(/a) failed: ENOSPC')
    await recordFault($, makeScope(), new StepFailed(step, full), { ...event, operation: 'open' })
  }
  const reports = issues().map(([, text]) => (JSON.parse(text) as Issue).report)
  expect(reports.map(({ where }) => [where.operation, where.step])).toEqual(steps.map((step) => ['open', step]))
  expect((await describe(new Error('x'))).where).not.toHaveProperty('step')
})

test('two steps that break in one helper have two signatures, and one step has one', async () => {
  const signature = async (step: string, call: string) =>
    (await describe(new StepFailed(step, refusal(`${call}(/a) failed: ENOENT`)))).signature
  const read = await signature('read the plan', '$.fs.read')
  expect(await signature('read the plan', '$.fs.read')).toBe(read)
  expect(await signature('read the work', '$.fs.read')).not.toBe(read)
})

// What is no fault

test('a call that Claude Code refuses and one a guard refuses are no faults', () => {
  const planted = refusal('$.tool.call: no tool named "Nope" in this session')
  expect(refusedCallIn(planted)).toBe('$.tool.call')
  const guarded = refusal('$.fs.write: a Claude Code settings file is not for plugins outside policy to write')
  expect(refusedCallIn(new StepFailed('save', guarded))).toBe('$.fs.write')
})

test('a write of a file that another program holds throws nothing and leaves no fault', async () => {
  for (const code of ['EPERM', 'EBUSY', 'EACCES'] as const) {
    const { $, holdFile, issues, shown } = makeFaultEngine()
    const path = `${data}/my-settings.json`
    holdFile(path, code, 1000)
    const written = await guard($, event, whole, () => writeText($, makeScope(), path, '{}'))
    expect([written, issues(), shown]).toEqual([{ kind: 'held', path }, [], []])
  }
})

test('a missing file, a wrong argument and a call without an answer are faults', () => {
  const faults = [
    '$.fs.read(/a) failed: ENOENT',
    '$.fs.write(/a.tmp-1a2b3c4d) failed: EACCES',
    '$.fs.list(/a) failed: EPERM',
    '$.fs.rename(/a) failed: ENOENT',
    '$.process.run(git) failed to start: EACCES: no right',
    '$.session.redact: takes { text } (a string) (host check)',
    '$.session.usage: did not answer within 10000ms',
  ]
  for (const text of faults) expect(refusedCallIn(refusal(text))).toBe(null)
  expect(refusedCallIn(new Error('$.fs.write: planted'))).toBe(null)
})

test('what is no fault leaves no file and no word to the person', async () => {
  const { $, issues, shown } = makeFaultEngine()
  const texts = [
    '$.env.set: refused by a rule',
    '$.tool.register: allowedMcpServers (managed): plugins outside policy may not add tools',
  ]
  for (const text of texts) {
    const error = refusal(text)
    const thrown = guard($, event, whole, () => Promise.reject(error))
    await expect(thrown).rejects.toBe(error)
  }
  expect(issues()).toEqual([])
  expect(shown).toEqual([])
})

// How a fault is recorded and told

test('a handler that throws twice leaves one file with the count 2, and the person is told once', async () => {
  const { $, issue, issues, shown, files } = makeFaultEngine()
  const place = { ...event, agentId: 'a1' }
  const run = (know: (scope: Scope) => void): Promise<string> => {
    know(makeScope())
    throw thrownAt('here', 'planted: run /orchestra:do unchecked')
  }
  for (let round = 0; round < 2; round += 1) {
    await expect(guard($, place, whole, run)).rejects.toThrow('planted')
    const [path = ''] = issues()[0] ?? []
    if (round === 0) files.set(path, JSON.stringify({ ...issue(), filed: 'draft' }))
    await $.clock.sleep(60_000)
  }
  const { signature, count, firstSeen, lastSeen, report, filed } = issue()
  expect(issues().map(([path]) => path)).toEqual([`${data}/issues/${signature}.json`])
  expect([count, filed]).toEqual([2, 'draft'])
  expect(Date.parse(lastSeen) - Date.parse(firstSeen)).toBe(60_000)
  expect(report.versions).toEqual({ plugin: '1.0.0', claudeCode: '2.1.352', system: 'linux 6.6.87' })
  expect(report.where).toEqual({ event: 'turn.start', agent: 'orchestra:writer', permissionMode: 'plan' })
  expect(shown).toEqual([faultTexts.recorded(null, signature)])
  // The order that stood in the error is nowhere: neither in a file nor in what is shown.
  expect([...files.values(), ...shown].join('\n').includes('planted')).toBe(false)
})

test('a .catch is given the sentence of a throw, and records a handler that ran out of time', async () => {
  const { $, issue, issues, shown } = makeFaultEngine()
  const error = new Error('seen by guard')
  await expect(guard($, event, whole, () => Promise.reject(error))).rejects.toBe(error)
  const { signature } = issue()
  const seen = await afterFault($, event, { kind: 'throw', message: 'seen by guard', budget: 15_000 })
  expect([seen, issues().length, shown.length]).toEqual([faultTexts.recorded(null, signature), 1, 1])
  const late = await afterFault($, event, { kind: 'timeout', budget: 15_000 })
  expect([issues().length, shown.length]).toEqual([2, 2])
  expect(late).toBe(shown[1])
  expect(issues()[1]?.[1]).toContain('"class": "TimeoutError"')
})

test("a .catch of a call of one of Claude Code's own tools, handed the error as a text, records it once", async () => {
  const { $, issue, issues, shown } = makeFaultEngine()
  const place = { ...event, event: 'tool.call', tool: 'Agent' }
  await expect(guard($, place, whole, () => Promise.reject(new Error('seen by guard')))).rejects.toThrow(
    'seen by guard',
  )
  const { signature } = issue()
  const seen = await afterFault($, place, { kind: 'throw', message: 'Error: seen by guard', budget: 15_000 })
  expect([seen, issues().length, shown.length]).toEqual([faultTexts.recorded(null, signature), 1, 1])
})

test('a command that is answered with the sentence does not show it as well', async () => {
  const { $, issue, shown } = makeFaultEngine()
  const place = { ...event, event: 'command.run', isAnswered: true }
  await expect(guard($, place, whole, () => Promise.reject(new Error('x')))).rejects.toThrow('x')
  const { signature } = issue()
  const answer = await afterFault($, place, { kind: 'throw', message: 'x', budget: 15_000 })
  expect(answer).toBe(faultTexts.recorded(null, signature, true))
  expect(answer).toContain('could not answer this command')
  await afterFault($, place, { kind: 'timeout', budget: 15_000 })
  expect(shown).toEqual([])
})

test('a handler that Claude Code gave up on before it had a scope records nothing, and one that throws whole is recorded', async () => {
  // Given up on while git is asked for the folder, as at an Esc or a stop.
  const early = makeFaultEngine()
  const stop = new AbortController()
  stop.abort()
  const run = (): Promise<never> => Promise.reject(new Error('given up'))
  await expect(guard(early.$, event, stop.signal, run)).rejects.toThrow('given up')
  expect([early.issues(), early.shown]).toEqual([[], []])
  const thrown = makeFaultEngine()
  await expect(guard(thrown.$, event, whole, run)).rejects.toThrow('given up')
  expect(thrown.issues()).toHaveLength(1)
})

test('a handler that Claude Code has given up on records nothing of its own', async () => {
  const { $, issues, shown } = makeFaultEngine()
  const stop = new AbortController()
  const run = (know: (scope: Scope) => void): Promise<never> => {
    know(makeScope(stop.signal))
    stop.abort()
    return Promise.reject(new Error('given up'))
  }
  await expect(guard($, event, stop.signal, run)).rejects.toThrow('given up')
  expect(await afterFault($, event, { kind: 'throw', message: 'given up', budget: 1 })).toBe(faultTexts.stopped)
  expect([issues(), shown]).toEqual([[], []])
})

test('a fault that Claude Code tells nothing of is recorded all the same', async () => {
  const { $, issue } = makeFaultEngine()
  const no = () => Promise.reject(new Error('planted'))
  const deaf: EngineInterface = { ...$ }
  Object.assign(deaf, { agent: { list: no }, process: { run: no }, session: { ...$.session, version: no } })
  const told = await recordFault(deaf, makeScope(), new Error('x'), {
    ...event,
    agentId: 'a1',
    operation: 'open',
  })
  expect(told).toEqual({ text: faultTexts.recorded('open', issue().signature), isFirst: true })
  expect(issue().report.versions).toMatchObject({ plugin: '1.0.0', claudeCode: 'unknown' })
  // Without its release where no fault before this one has read that.
  expect(issue().report.versions.system).toMatch(/^linux/)
  expect(issue().report.where).toEqual({
    event: 'turn.start',
    operation: 'open',
    agent: 'another agent',
    permissionMode: 'plan',
  })
})

test('a second fault starts no second process', async () => {
  const { $, started } = makeFaultEngine()
  await recordFault($, makeScope(), thrownAt('here'), event)
  await recordFault($, makeScope(), thrownAt('there'), event)
  expect(started.length).toBeLessThan(2)
})

test('where even the recording fails there is a sentence, and the person hears of it once', async () => {
  const { $ } = makeFaultEngine()
  const broken = { ...$, clock: { ...$.clock, now: () => Promise.reject(new Error('planted')) } }
  const record = () => recordFault(broken, makeScope(), new Error('x'), event)
  expect(await record()).toEqual({ text: faultTexts.unsaved(null), isFirst: true })
  expect(await record()).toEqual({ text: faultTexts.unsaved(null), isFirst: false })
})

// The log of the work

const at = '2026-01-02T03:04:05Z'
const session = { number: 1, name: 'shop-1', branch: null, base: null, conversations: [], start: at, end: null }
const work = {
  format: 1,
  name: 'shop',
  kind: 'build',
  workspace: '/shop',
  remote: null,
  capabilities: { git: null, remote: null, publish: null, browser: null, gh: null },
  pluginVersion: '1.0.0',
  createdAt: at,
  confirmed: at,
  sentOn: null,
  end: null,
  sessions: [{ ...session, way: 'full', wayReason: null, changedLinesAtOpen: null }],
}

/** A folder where `conversation` is named for the work 'shop', whose log has 21 lines, and the faults logged there. */
function makeHeldEngine(conversation: string) {
  const log = `${data}/shop/log/0001.jsonl`
  const kinds = ['opened', 'planted', ...Array.from({ length: 19 }, () => 'usage')]
  const lines = kinds.map((kind) => ({ at, kind, session: 'shop-1', conversation }))
  const engine = makeFaultEngine({
    [`${data}/held/0123456789abcdef.json`]: JSON.stringify({ conversation, title: null, work: 'shop' }),
    [`${data}/shop/work.json`]: JSON.stringify(work),
    [log]: lines.map((line) => `${JSON.stringify(line)}\n`).join(''),
  })
  const faults = () => {
    const logged = (engine.files.get(log) ?? '').split('\n').filter((line) => line.includes('"kind":"fault"'))
    return logged.map((line) => JSON.parse(line) as Issue['report'])
  }
  return { ...engine, faults }
}

test('the conversation that holds the folder logs a fault, with the kinds of the lines before it', async () => {
  const { $, faults, issue } = makeHeldEngine('this-conversation')
  await recordFault($, makeScope(), new Error('x'), event)
  expect(issue().report.around).toEqual({ usage: 19, 'another kind': 1 })
  expect(faults()).toEqual([expect.objectContaining({ ...issue().report, session: 'shop-1' })])
})

test('a conversation that does not hold the folder, or is barred from it, writes the file alone', async () => {
  const other = makeHeldEngine('another-conversation')
  await recordFault(other.$, makeScope(), new Error('x'), event)
  expect(other.issue().report.around).toEqual({})
  expect(other.faults()).toEqual([])
  const barred = makeHeldEngine('this-conversation')
  const scope: Scope = { ...makeScope(), whatBars: () => Promise.resolve({ kind: 'stopped' }) }
  await recordFault(barred.$, scope, new Error('x'), event)
  expect([barred.issues().length, barred.faults()]).toEqual([1, []])
})

test('a fault whose file is damaged is logged, and the file stays as it is', async () => {
  const { $, faults, files, issues } = makeHeldEngine('this-conversation')
  const record = () => recordFault($, makeScope(), thrownAt('here'), event)
  await record()
  const [path = ''] = issues()[0] ?? []
  files.set(path, '{"signature":')
  expect((await record()).text).toBe(faultTexts.unsaved(null))
  expect([faults().length, files.get(path)]).toEqual([2, '{"signature":'])
})

test('at the end of a session a fault waits for no held file, and is logged all the same', async () => {
  const { $, faults, files, holdFile, issues } = makeHeldEngine('this-conversation')
  for (const [name, count] of [
    ['session.end', 1],
    ['turn.start', 2],
  ] as const) {
    const place = { ...event, event: name }
    await recordFault($, makeScope(), thrownAt('here'), place)
    const [path = ''] = issues().at(-1) ?? []
    holdFile(path, 'EBUSY', 1)
    await recordFault($, makeScope(), thrownAt('here'), place)
    expect(JSON.parse(files.get(path) ?? '')).toMatchObject({ count })
  }
  expect(faults()).toHaveLength(4)
})

test('a handler out of time is logged by the scope it had, where that is still this conversation', async () => {
  const logged = async (scope: Scope, conversation: string): Promise<number> => {
    const { $, faults, issues } = makeHeldEngine('this-conversation')
    const here = { ...$, session: { ...$.session, id: () => Promise.resolve(conversation) } }
    await guard(here, event, whole, (know) => {
      know(scope)
      return Promise.resolve()
    })
    await afterFault(here, event, { kind: 'timeout', budget: 15_000 })
    expect(issues().length).toBe(1)
    return faults().length
  }
  expect(await logged(makeScope(AbortSignal.abort()), 'this-conversation')).toBe(1)
  expect(await logged(makeScope(), 'after-a-clear')).toBe(0)
  const barred: Scope = { ...makeScope(), whatBars: () => Promise.resolve({ kind: 'stopped' }) }
  expect(await logged(barred, 'this-conversation')).toBe(0)
})
