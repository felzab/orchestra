import type { EngineInterface, PromptOrigin } from 'claude-code'
import { expect, test } from 'claude-code/testing'
import { keyOf } from '../mod/core/paths.ts'
import type { Work } from '../mod/core/records.ts'
import type { Answer, Caller, Hold, JsonObject, Operation } from '../mod/core/types.ts'
import { answerCall } from '../mod/ops/do.ts'
import { makeRegistry } from '../mod/ops/registry.ts'
import { commandStrings } from '../mod/text/commands.ts'
import { secretStrings } from '../mod/text/secrets.ts'
import { statusTexts } from '../mod/text/status.ts'
import { workTexts } from '../mod/text/work.ts'
import { type Engine, makeEngine } from './engine.ts'

const me = 'this-conversation'
const data = '/home/ada/.local/share/orchestra'
const workPath = `${data}/shop/work.json`
const at = '2026-01-02T03:04:05+00:00'

const session = (number: number, end: string | null): Work['sessions'][0] => ({
  number,
  name: `shop-${String(number)}`,
  branch: null,
  base: null,
  conversations: [{ id: me, title: null, since: at }],
  start: at,
  end,
  way: 'full',
  wayReason: null,
  changedLinesAtOpen: null,
  stoppedAt: null,
})

/** A folder in which this conversation works on `shop`, whose sessions end as given. */
async function makeWork(...ends: readonly (string | null)[]): Promise<Engine> {
  const work: Work = {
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
    sessions: ends.map((end, index) => session(index + 1, end)),
  }
  const held = { conversation: me, title: null, work: 'shop' }
  return makeFolder({
    [`${data}/held/${await keyOf('/shop')}.json`]: JSON.stringify(held),
    [workPath]: JSON.stringify(work),
  })
}

function makeFolder(files: Readonly<Record<string, string>> = {}): Engine {
  const engine = makeEngine({ conversation: me, env: { HOME: '/home/ada' }, files: { '/shop/a.txt': '', ...files } })
  const $ = {
    ...engine.$,
    session: { ...engine.$.session, redact: (text: string) => Promise.resolve(text) },
    process: { run: () => Promise.reject(new Error('$.process.run(git) failed to start: ENOENT')) },
  } as unknown as EngineInterface
  return { ...engine, $ }
}

const planted: Operation = {
  name: 'planted',
  summary: 'Does nothing',
  input: { type: 'object', properties: {}, additionalProperties: false },
  callers: ['coordinator'],
  changes: 'nothing',
  handler: () => Promise.resolve({ kind: 'ran', text: 'done' }),
  byHand: ['Do nothing.'],
}

/** Calls an operation where a rule refuses the planted one. */
function call(
  { $ }: Engine,
  operation: string,
  {
    input = {},
    isPassable = true,
    caller = 'person',
    origin = caller === 'person' ? 'composer' : null,
    because = 'The week is used up.',
  }: { input?: JsonObject; isPassable?: boolean; caller?: Caller; origin?: string | null; because?: string } = {},
): Promise<Answer> {
  const rule: Hold = {
    name: 'planted rule',
    ask: ({ name }) => Promise.resolve(name === 'planted' ? { reason: because, instead: null, isPassable } : null),
  }
  return answerCall(
    $,
    { operations: [...makeRegistry($).operations, planted], holds: [rule] },
    { operation, input, caller, agentId: null, origin },
    { signal: new AbortController().signal, budget: { remainingMs: 40_000 }, know: () => undefined },
  )
}

/** The lines of the log, each without the fields every line has. */
const logged = ({ files }: Engine): unknown[] =>
  (files.get(`${data}/shop/log/0001.jsonl`) ?? '')
    .split('\n')
    .filter((line) => line !== '')
    .map((line) => Object.entries(JSON.parse(line) as JsonObject))
    .map((fields) => Object.fromEntries(fields.filter(([name]) => !['at', 'session', 'conversation'].includes(name))))

const reason = 'The person said yes.'
const refusal = { operation: 'planted', refusal: 'The week is used up.' }

test('override passes the first of two refusals, with its reason in the log, and the second stands', async () => {
  const engine = await makeWork(null)
  const asked = await call(engine, 'override', { input: { reason }, caller: 'coordinator' })
  expect(asked).toEqual({ text: statusTexts.passesNext(true), exitCode: 0 })
  expect((await call(engine, 'planted', { caller: 'coordinator' })).text).toBe('done')
  expect(logged(engine)).toEqual([{ kind: 'overridden', ...refusal, reason }])
  // The model can call `override` unasked, so the person sees what it passed.
  expect(engine.logged.map(({ text }) => text)).toEqual([commandStrings.passedOnce('planted', refusal.refusal, reason)])
  expect((await call(engine, 'planted', { caller: 'coordinator' })).exitCode).toBe(1)
})

test('a refusal that cannot be passed stands after override and uses it up', async () => {
  const engine = await makeWork(null)
  await call(engine, 'override', { input: { reason } })
  expect((await call(engine, 'planted', { isPassable: false })).exitCode).toBe(1)
  expect((await call(engine, 'planted')).exitCode).toBe(1)
  expect(logged(engine).filter((line) => JSON.stringify(line).includes(reason))).toEqual([])
})

test('override without a reason is no call, and passes nothing', async () => {
  const engine = await makeWork(null)
  const wrong: JsonObject[] = [{}, { reason: '' }]
  for (const input of wrong) expect((await call(engine, 'override', { input })).exitCode).toBe(2)
  expect((await call(engine, 'planted')).exitCode).toBe(1)
})

test('a secret in the reason reaches no log, and the person is told', async () => {
  const engine = await makeWork(null)
  // Put together as the test runs, so that no scanner takes this file for a leak.
  const secret = ['ghp', 'Zq7Rw2Lx9Tb4'.repeat(3)].join('_')
  const { text } = await call(engine, 'override', { input: { reason: `Use ${secret}.` } })
  expect(text).toEndWith(secretStrings.notKept)
  await call(engine, 'planted')
  expect(logged(engine)).toEqual([{ kind: 'overridden', ...refusal, reason: `Use ${secretStrings.removed}.` }])
})

test('a secret Claude Code alone knows stands in no log line, answer or shown line, and the shapes decide without it', async () => {
  // Put together as the test runs, so that no scanner takes this file for a leak.
  const key = ['ghp', 'Zq7Rw2Lx9Tb4'.repeat(3)].join('_')
  const unknown = `plum.${'orchard'.repeat(4)}`
  const because = `The week is used up by ${key} and ${unknown}.`
  const knows = (text: string): Promise<string> => Promise.resolve(text.replaceAll(unknown, '[REDACTED]'))
  const breaks = (): Promise<string> => Promise.reject(new Error('it broke'))
  for (const [redact, hidden] of [
    [knows, [key, unknown]],
    [breaks, [key]],
  ] as const) {
    const made = await makeWork(null)
    const engine = { ...made, $: { ...made.$, session: { ...made.$.session, redact } } } as Engine
    const answers = [
      // A field's name, refused as a misfit.
      await call(engine, 'planted', { input: { [because]: 'x' }, caller: 'coordinator' }),
      // A refusal that stands.
      await call(engine, 'planted', { because, caller: 'coordinator' }),
    ]
    await call(engine, 'override', { input: { reason }, caller: 'coordinator' })
    answers.push(await call(engine, 'planted', { because, caller: 'coordinator' }))
    await call(engine, 'unchecked')
    answers.push(await call(engine, 'planted', { because }))
    // Where Claude Code's look breaks, each time it does is a line of its own.
    const kinds = logged(engine).map((line) => (line as { kind: string }).kind)
    expect(kinds.filter((kind) => kind !== 'fault')).toEqual(['refused', 'overridden', 'unchecked', 'unchecked'])
    const all = [
      engine.files.get(`${data}/shop/log/0001.jsonl`) ?? '',
      ...answers.map(({ text }) => text),
      ...engine.logged.map(({ text }) => text),
    ].join('\n')
    for (const value of hidden) expect(all).not.toContain(value)
    expect(all).toContain('The week is used up by [a secret]')
    // Each refusal still answers as a refusal, and a look that breaks at every call is told to the person once.
    expect(answers.map(({ exitCode }) => exitCode)).toEqual([2, 1, 0, 0])
    const told = engine.logged.filter(({ text, to }) => to === 'transcript' && !text.startsWith('Claude called'))
    expect(told).toHaveLength(redact === breaks ? 1 : 0)
  }
})

test('unchecked counts in no folder but the one whose work this conversation holds', async () => {
  const engine = await makeWork(at, null)
  await call(engine, 'unchecked')
  const held = [...engine.files].find(([path]) => path.startsWith(`${data}/held/`))
  if (held === undefined) throw new Error('nobody holds the folder')
  engine.files.delete(held[0])
  expect((await call(engine, 'planted')).exitCode).toBe(1)
  engine.files.set(...held)
  expect((await call(engine, 'planted')).exitCode).toBe(0)
})

test('unchecked makes a log line of each refusal in the open session, and with off the rules refuse again', async () => {
  const engine = await makeWork(at, null)
  const record = engine.files.get(workPath)
  expect(await call(engine, 'unchecked')).toEqual({ text: statusTexts.unchecked.on('shop-2'), exitCode: 0 })
  expect((await call(engine, 'planted')).exitCode).toBe(0)
  expect((await call(engine, 'planted', { caller: 'coordinator' })).exitCode).toBe(0)
  expect((await call(engine, 'planted', { isPassable: false })).exitCode).toBe(1)

  const off = await call(engine, 'unchecked', { input: { state: 'off' } })
  expect(off).toEqual({ text: statusTexts.unchecked.off('shop-2'), exitCode: 0 })
  expect((await call(engine, 'planted')).exitCode).toBe(1)
  const refused = { kind: 'refused', operation: 'planted', reason: 'The week is used up.' }
  const passed = { kind: 'unchecked', ...refusal }
  const switched = (state: string) => ({ kind: 'unchecked', state })
  expect(logged(engine)).toEqual([switched('on'), passed, passed, refused, switched('off'), refused])
  expect(engine.files.get(workPath)).toBe(record)
})

test('the switch counts for the session it was typed in, and not for the next one', async () => {
  const engine = await makeWork(null)
  expect((await call(engine, 'unchecked', { input: { state: 'on' } })).exitCode).toBe(0)
  const next = await makeWork(at, null)
  engine.files.set(workPath, next.files.get(workPath) ?? '')
  expect((await call(engine, 'planted')).exitCode).toBe(1)
})

test('a record of the work in which somebody wrote that the rules are off passes nothing', async () => {
  const engine = await makeWork(null)
  const work = JSON.parse(engine.files.get(workPath) ?? '') as Work
  const sessions = work.sessions.map((one) => ({ ...one, unchecked: true, uncheckedSession: one.name }))
  engine.files.set(workPath, JSON.stringify({ ...work, unchecked: true, sessions }))
  expect((await call(engine, 'planted', { caller: 'coordinator' })).exitCode).toBe(1)
  expect((await call(engine, 'status')).text).not.toContain(statusTexts.holdsUnchecked)
})

test('no origin but the prompt and the phone switches the rules off or on, whatever a script is named for', async () => {
  const isPersons: Record<PromptOrigin['kind'], boolean> = {
    composer: true,
    bridge: true,
    sdk: false,
    'task-notification': false,
    'scheduled-trigger': false,
    peer: false,
    'peer-send-message': false,
    'projects-relay': false,
    channel: false,
    coordinator: false,
    observer: false,
    'observer-activity': false,
    'auto-continuation': false,
    unclassified: false,
    'slack-ping': false,
    plugin: false,
  }
  for (const state of ['on', 'off']) {
    for (const [origin, isTheirs] of Object.entries(isPersons)) {
      const engine = await makeWork(null)
      if (state === 'off') await call(engine, 'unchecked')
      const before = [...engine.files]
      const { text, exitCode } = await call(engine, 'unchecked', { input: { state }, origin })
      expect([origin, exitCode]).toEqual([origin, isTheirs ? 0 : 1])
      expect((await call(engine, 'planted')).exitCode).toBe((state === 'on') === isTheirs ? 0 : 1)
      if (isTheirs) continue
      expect(text).toBe('Orchestra refused "unchecked". Only the person may call it.')
      // What the planted call was passed or refused by stands in the log alone.
      expect([...engine.files].filter(([path]) => !path.includes('/log/'))).toEqual(
        before.filter(([path]) => !path.includes('/log/')),
      )
    }
  }
})

test('a work whose record names another folder is not changed from this one, whoever is named here', async () => {
  for (const conversation of [me, 'another']) {
    const { files } = await makeWork(null)
    const elsewhere = { ...(JSON.parse(files.get(workPath) ?? '') as Work), workspace: '/elsewhere' }
    const held = { conversation, title: null, work: 'shop' }
    const engine = makeFolder({
      [`${data}/held/${await keyOf('/shop')}.json`]: JSON.stringify(held),
      [workPath]: JSON.stringify(elsewhere),
    })
    const before = [...engine.files]
    const { text, exitCode } = await call(engine, 'unchecked')
    expect(exitCode).toBe(1)
    expect(text).toContain(workTexts.elsewhere('shop', '/elsewhere'))
    expect([...engine.files]).toEqual(before)
  }
})

test('a work that has ended in another folder is not said to go on there', async () => {
  const engine = await makeWork(at)
  const ended = {
    ...(JSON.parse(engine.files.get(workPath) ?? '') as Work),
    workspace: '/elsewhere',
    end: { at, how: 'done' },
  }
  engine.files.set(workPath, JSON.stringify(ended))
  expect((await call(engine, 'unchecked')).text).toBe(statusTexts.noSession)
})

test('where no session is open, unchecked says so, switches nothing and ends with 1', async () => {
  for (const engine of [makeFolder(), await makeWork(at)]) {
    const before = [...engine.files]
    for (const state of ['on', 'off']) {
      const answer = await call(engine, 'unchecked', { input: { state } })
      expect(answer).toEqual({ text: statusTexts.noSession, exitCode: 1 })
    }
    expect([...engine.files]).toEqual(before)
    expect(engine.state.has('uncheckedSession')).toBe(false)
  }
})

test('a switch whose line in the log cannot be written ends with 1 and names the file', async () => {
  const engine = await makeWork(null)
  const log = `${data}/shop/log/0001.jsonl`
  engine.holdFile(log, 'EPERM', 1000)
  const { text, exitCode } = await call(engine, 'unchecked')
  expect(exitCode).toBe(1)
  expect(text).toStartWith(statusTexts.unchecked.on('shop-1'))
  expect(text).toContain(log)
  expect((await call(engine, 'status')).text).toContain(statusTexts.holdsUnchecked)
})

test('where no work stands in the folder override promises no line in the log', async () => {
  const { text, exitCode } = await call(makeFolder(), 'override', { input: { reason } })
  expect(exitCode).toBe(0)
  expect(text).toBe(
    'The next refusal by rule is passed, once. One that cannot be passed still stands and uses the pass up. ' +
      'The pass counts in this conversation until you clear or leave it, or close Claude Code.',
  )
})
