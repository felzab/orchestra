import type { EngineInterface } from 'claude-code'
import { expect, test } from 'claude-code/testing'
import { keyOf } from '../mod/core/paths.ts'
import type { Work } from '../mod/core/records.ts'
import type { Answer, Caller, JsonObject, Outcome } from '../mod/core/types.ts'
import { answerCall } from '../mod/ops/do.ts'
import { makeRegistry } from '../mod/ops/registry.ts'
import { commandStrings } from '../mod/text/commands.ts'
import { secretStrings } from '../mod/text/secrets.ts'
import { statusTexts } from '../mod/text/status.ts'
import { planted } from './caller.ts'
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
  way: 'thorough',
  wayReason: null,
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
    pluginVersion: '1.0.0',
    createdAt: at,
    confirmed: at,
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
    process: { run: () => Promise.reject(new Error('$.process.run(git) failed to start: ENOENT')) },
  } as unknown as EngineInterface
  return { ...engine, $ }
}

/** Calls an operation, or the planted one, which refuses. */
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
  const refusal = { reason: because, instead: null }
  const goOn = (): Promise<Outcome> => Promise.resolve({ kind: 'ran', text: 'done' })
  const refusing = planted(() =>
    Promise.resolve(
      isPassable
        ? { kind: 'refused', refusal: { ...refusal, isPassable }, others: [], work: 'shop', goOn }
        : { kind: 'refused', refusal: { ...refusal, isPassable } },
    ),
  )
  return answerCall(
    $,
    { operations: [...makeRegistry($).operations, refusing] },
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
    // `override` takes a secret out itself, so the reason is set past it.
    engine.state.set('passOnce', because)
    answers.push(await call(engine, 'planted', { because, caller: 'coordinator' }))
    // Where Claude Code's look breaks, each time it does is a line of its own.
    const kinds = logged(engine).map((line) => (line as { kind: string }).kind)
    expect(kinds.filter((kind) => kind !== 'fault')).toEqual(['refused', 'overridden'])
    const all = [
      engine.files.get(`${data}/shop/log/0001.jsonl`) ?? '',
      ...answers.map(({ text }) => text),
      ...engine.logged.map(({ text }) => text),
    ].join('\n')
    for (const value of hidden) expect(all).not.toContain(value)
    expect(all).toContain('The week is used up by [a secret]')
    // Each refusal still answers as a refusal, and a look that breaks at every call is told to the person once.
    expect(answers.map(({ exitCode }) => exitCode)).toEqual([2, 1, 0])
    const told = engine.logged.filter(({ text, to }) => to === 'transcript' && !text.startsWith('Claude called'))
    expect(told).toHaveLength(redact === breaks ? 1 : 0)
  }
})

test('where no work stands in the folder override promises no line in the log', async () => {
  const { text, exitCode } = await call(makeFolder(), 'override', { input: { reason } })
  expect(exitCode).toBe(0)
  expect(text).toBe(statusTexts.passesNext(false))
})
