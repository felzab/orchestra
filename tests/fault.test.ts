import type { EngineInterface } from 'claude-code'
import { expect, test } from 'claude-code/testing'
import { describeFault, refusedCallIn, StepFailed } from '../mod/core/fault.ts'
import type { Asked, FaultPlace } from '../mod/core/fault.ts'
import type { Issue } from '../mod/core/records.ts'
import type { Scope } from '../mod/core/types.ts'
import { afterFault, guard, recordFault } from '../mod/io/fault.ts'
import { writeText } from '../mod/io/store.ts'
import { step } from '../mod/io/work.ts'
import { commandStrings } from '../mod/text/commands.ts'
import { faultTexts } from '../mod/text/faults.ts'
import { call, faultsIn, makeCaller, planted, shownIn } from './caller.ts'
import { makeEngine } from './engine.ts'

const data = '/home/ada/.local/share/orchestra'
/** The signal of a handler that Claude Code has not given up on. */
const whole = new AbortController().signal

const event: FaultPlace = { event: 'turn.start', operation: null, tool: null, agentId: null }
const versions = { plugin: '1.0.0', claudeCode: '2.1.352', system: 'linux 6.6' }
const nothingAsked: Asked = { agentType: null, permissionMode: null }

const describe = (error: unknown, place: Partial<FaultPlace> = {}, asked = nothingAsked) =>
  describeFault(error, { ...event, agentId: asked.agentType === null ? null : 'a1', ...place }, asked, versions)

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

/**
 * The made-up `$` with what a fault asks for beside the files and the state, and the lines it showed. The person wants to be
 * told of a fault alone: tests/issue.test.ts holds the report they are offered otherwise.
 */
function makeFaultEngine(files: Readonly<Record<string, string>> = {}) {
  const own = {
    '/plugin/.claude-plugin/plugin.json': '{"version":"1.0.0"}',
    [`${data}/my-settings.json`]: '{"faultReports":"never"}',
  }
  const engine = makeEngine({ env: { HOME: '/home/ada' }, files: { ...own, ...files } })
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
    const report = JSON.stringify(await describe(error, { tool: 'mcp__Ada Lovelace__x' }, asked))
    for (const value of [...planted, 'Ada']) expect(report.includes(value)).toBe(false)
  }
})

test('a fault says where it came up, and calls by its name only what is public', async () => {
  const where = async (tool: string, agentType: string) =>
    (await describe(new Error('x'), { tool }, { agentType, permissionMode: 'plan' })).where
  const here = { event: 'turn.start', permissionMode: 'plan' }
  expect(await where('mcp__orchestra__open', 'orchestra:writer')).toEqual({
    ...here,
    tool: 'mcp__orchestra__open',
    agent: 'orchestra:writer',
  })
  expect(await where('mcp__ledger__pay', 'ledger:clerk')).toEqual({
    ...here,
    tool: 'another tool',
    agent: 'another agent',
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
  // Where the memory was swept before the stack was read, it names none.
  for (const file of ['[source:99]', 'unknown']) {
    const renamed = thrownAt('here')
    renamed.stack = renamed.stack?.replace(/\[source:\d+\]/g, file) ?? ''
    expect(await signature(renamed)).toBe(one)
  }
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

test('two steps of one operation that fail alike leave two files, each names its step, and the system is asked for its name once', async () => {
  const { $, issues, started } = makeFaultEngine()
  const steps = ['write the request', 'write the record of the work']
  for (const step of steps) {
    const failed = refusal('$.fs.write(/a) failed: EIO')
    await recordFault($, makeScope(), new StepFailed(step, failed), { ...event, operation: 'open' })
  }
  const reports = issues().map(([, text]) => (JSON.parse(text) as Issue).report)
  expect(reports.map(({ where }) => [where.operation, where.step])).toEqual(steps.map((step) => ['open', step]))
  expect(started.filter((program) => program === 'uname').length).toBeLessThan(2)
})

// What is no fault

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
    '$.process.run(git) failed to start: EACCES: no right',
    '$.session.redact: takes { text } (a string) (host check)',
    '$.session.usage: did not answer within 10000ms',
  ]
  for (const text of faults) expect(refusedCallIn(refusal(text))).toBe(null)
  expect(refusedCallIn(new Error('$.fs.write: planted'))).toBe(null)
})

test('a call that Claude Code refuses is no fault: it leaves no file and no word to the person', async () => {
  const { $, issues, shown } = makeFaultEngine()
  const refused = [
    refusal('$.env.set: refused by a rule'),
    new StepFailed('save', refusal('$.fs.write: a settings file is not for plugins outside policy to write')),
  ]
  for (const error of refused) {
    await expect(guard($, event, whole, () => Promise.reject(error))).rejects.toBe(error)
  }
  expect([issues(), shown]).toEqual([[], []])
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
    // As a release before this one wrote the file.
    if (round === 0) files.set(path, JSON.stringify({ ...issue(), filed: null }))
    await $.clock.sleep(60_000)
  }
  const { signature, count, firstSeen, lastSeen, report } = issue()
  expect(issues().map(([path]) => path)).toEqual([`${data}/issues/${signature}.json`])
  expect(count).toBe(2)
  expect(Date.parse(lastSeen) - Date.parse(firstSeen)).toBe(60_000)
  expect(report.versions).toEqual({ plugin: '1.0.0', claudeCode: '2.1.352', system: 'linux 6.6.87' })
  expect(report.where).toEqual({ event: 'turn.start', agent: 'orchestra:writer', permissionMode: 'plan' })
  expect(shown).toEqual([faultTexts.recorded(null, signature)])
  // The order that stood in the error is nowhere: neither in a file nor in what is shown.
  expect([...files.values(), ...shown].join('\n').includes('planted')).toBe(false)
})

test('a fault that comes up in several handlers at once is told once', async () => {
  const { $, issue, shown } = makeFaultEngine()
  // Within one pass over its tools Claude Code answers each read of the state as it stood before the pass.
  const passing = { ...$, state: { ...$.state, get: () => Promise.resolve({ value: undefined }) } } as unknown as EngineInterface
  const error = new Error('x')
  const run = (know: (scope: Scope) => void): Promise<never> => {
    know(makeScope())
    return Promise.reject(error)
  }
  await Promise.allSettled([1, 2, 3].map(() => guard(passing, event, whole, run)))
  expect(issue().count).toBe(3)
  expect(shown).toEqual([faultTexts.recorded(null, issue().signature)])
})

test('a .catch is given the sentence of a throw, and records a handler that ran out of time', async () => {
  const { $, issue, issues, shown } = makeFaultEngine()
  const error = new Error('seen by guard')
  await expect(guard($, event, whole, () => Promise.reject(error))).rejects.toBe(error)
  const { signature } = issue()
  // The second is how a call of one of Claude Code's own tools hands it on.
  for (const message of ['seen by guard', 'Error: seen by guard']) {
    const seen = await afterFault($, event, { kind: 'throw', message, budget: 15_000 })
    expect([seen, issues().length, shown.length]).toEqual([faultTexts.recorded(null, signature), 1, 1])
  }
  const late = await afterFault($, event, { kind: 'timeout', budget: 15_000 })
  expect([issues().length, shown.length]).toEqual([2, 2])
  expect(late).toBe(shown[1])
  expect(issues()[1]?.[1]).toContain('"class": "TimeoutError"')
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

test('a handler that Claude Code has given up on records nothing of its own, also before it has a scope', async () => {
  const { $, issues, shown } = makeFaultEngine()
  const run = (): Promise<never> => Promise.reject(new Error('given up'))
  await expect(guard($, event, AbortSignal.abort(), run)).rejects.toThrow('given up')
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
  expect(told).toMatchObject({ text: faultTexts.recorded('open', issue().signature), isFirst: true })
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

test('where even the recording fails there is a sentence, and the person hears of it once', async () => {
  const { $ } = makeFaultEngine()
  const broken = { ...$, clock: { ...$.clock, now: () => Promise.reject(new Error('planted')) } }
  const record = () => recordFault(broken, makeScope(), new Error('x'), event)
  expect(await record()).toEqual({ text: faultTexts.unsaved(null), isFirst: true })
  expect(await record()).toEqual({ text: faultTexts.unsaved(null), isFirst: false })
})

test('on a full disk a call says so alone, and any other failed write is a fault with the steps by hand', async () => {
  for (const code of ['ENOSPC', 'EIO']) {
    for (const caller of ['person', 'coordinator'] as const) {
      const engine = makeCaller()
      const write = (path: string) => Promise.reject(refusal(`$.fs.write(${path}) failed: ${code}`))
      const $ = { ...engine.$, fs: { ...engine.$.fs, write } } as unknown as EngineInterface
      const operation = planted(async (scope) => {
        await step('write the plan', () => writeText($, scope, `${data}/shop/plan.json`, '{}'))
        return { kind: 'ran', text: 'done' }
      })
      const full = faultTexts.full('planted')
      const byHand = commandStrings.broke('planted', faultTexts.unsaved('planted', caller === 'person'), 'write the plan', operation.byHand)
      const text = code === 'ENOSPC' ? full : byHand
      // Twice, since the person who did not type the call is shown the sentence once.
      for (let round = 0; round < 2; round += 1) expect(await call({ $ }, operation, caller)).toEqual({ text, exitCode: 1 })
      if (code === 'ENOSPC') expect(shownIn(engine)).toEqual(caller === 'person' ? [] : [full])
      expect(faultsIn(engine)).toEqual([])
    }
  }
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
  pluginVersion: '1.0.0',
  createdAt: at,
  confirmed: at,
  end: null,
  sessions: [{ ...session, way: 'thorough', wayReason: null }],
}

/** A folder where `conversation` is named for the work 'shop', and the faults logged there. */
function makeHeldEngine(conversation: string) {
  const log = `${data}/shop/log/0001.jsonl`
  const engine = makeFaultEngine({
    [`${data}/held/0123456789abcdef.json`]: JSON.stringify({ conversation, title: null, work: 'shop' }),
    [`${data}/shop/work.json`]: JSON.stringify(work),
  })
  const faults = () => {
    const logged = (engine.files.get(log) ?? '').split('\n').filter((line) => line.includes('"kind":"fault"'))
    return logged.map((line) => JSON.parse(line) as Issue['report'])
  }
  return { ...engine, faults }
}

test('the conversation that holds the folder logs a fault', async () => {
  const { $, faults, issue } = makeHeldEngine('this-conversation')
  await recordFault($, makeScope(), new Error('x'), event)
  expect(faults()).toEqual([expect.objectContaining({ ...issue().report, session: 'shop-1' })])
})

test('a conversation that does not hold the folder, or is barred from it, writes the file alone', async () => {
  const other = makeHeldEngine('another-conversation')
  await recordFault(other.$, makeScope(), new Error('x'), event)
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
