import type { EngineInterface } from 'claude-code'
import { expect, test } from 'claude-code/testing'
import { StepFailed } from '../mod/core/fault.ts'
import { readTyped } from '../mod/core/fields.ts'
import type { Issue, Work } from '../mod/core/records.ts'
import type { Hold, JsonObject, Operation, Refusal, Touch } from '../mod/core/types.ts'
import { answerCall, answerTyped } from '../mod/ops/do.ts'
import { findOperation, makeRegistry, type Registry } from '../mod/ops/registry.ts'
import { printSections } from '../mod/ops/sections.ts'
import { commandStrings } from '../mod/text/commands.ts'
import { faultTexts } from '../mod/text/faults.ts'
import { storeTexts } from '../mod/text/store.ts'
import { workTexts } from '../mod/text/work.ts'
import {
  answering,
  broken,
  call,
  callers,
  callOf,
  data,
  done,
  faultsIn,
  held,
  logged,
  makeCaller,
  me,
  planted,
  ran,
  recorded,
  run,
  shownIn,
  worked,
} from './caller.ts'
import type { Given } from './engine.ts'

/** The same engine on a disk that takes no file whose path holds `part`. */
const onFullDisk = (engine: ReturnType<typeof makeCaller>, part: string): ReturnType<typeof makeCaller> => {
  const write = (path: string, text: string): Promise<unknown> =>
    path.includes(part) ? Promise.reject(new Error('ENOSPC: no space left')) : engine.$.fs.write(path, text)
  return { ...engine, $: { ...engine.$, fs: { ...engine.$.fs, write } } as unknown as EngineInterface }
}

// Who calls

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
  engine.state.set('typedStart', { page: 'start', turnId: 'the-first' })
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

// The fields

test('a call with a wrong field changes nothing and ends with 2', async () => {
  const { operations } = makeRegistry(makeCaller().$)
  for (const { name, input } of operations) {
    const rights: Readonly<Record<string, JsonObject>> = {
      open: { work: 'shop' },
      override: { reason: 'why' },
      brief: { item: 'S1', job: 'build' },
      report: {
        status: 'done',
        summary: 'Done.',
        done: [],
        requirements: [],
        findings: [],
        questions: [],
        notVerified: [],
        wrongInBrief: [],
        besides: [],
      },
    }
    const right = rights[name] ?? {}
    const wrong: [string, JsonObject][] = [['no-such-field', { ...right, 'no-such-field': 1 }]]
    for (const field of Object.keys(input.properties)) wrong.push([field, { ...right, [field]: 7 }])
    for (const field of input.required ?? []) {
      wrong.push([field, Object.fromEntries(Object.entries(right).filter(([key]) => key !== field))])
    }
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

test('a call with two wrong fields names both, so that one further call can be right', async () => {
  const engine = makeCaller(worked('other'))
  const input = { item: 'S0', job: 7 }
  const answer = await answerCall(engine.$, makeRegistry(engine.$), callOf('brief', 'coordinator', input), run)
  expect(answer.exitCode).toBe(2)
  expect(answer.text).toContain(
    `"item" takes the id of the plan's item, such as S7; "job" takes a text that is not empty.`,
  )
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
  expect(text).toBe(workTexts.notTaken(held))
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
    expect(answer.text).toBe(workTexts.notTaken(held))
    expect((await engine.$.clock.now()) - start).toBeLessThan(remainingMs * 0.8)
  }
})

test('what nobody typed is declined beside a session without an end, for the work and for a value of the person', async () => {
  const script = { ...callOf('planted', 'person'), origin: 'sdk' }
  const own = callOf('planted', 'coordinator')
  for (const [changes, incoming] of [
    ['the work', script],
    ['the work', own],
    ["the person's values", own],
  ] as const) {
    const engine = makeCaller(worked('other'))
    const before = [...engine.files]
    const registry: Registry = { operations: [changing(changes)], holds: [] }
    const answer = await answerCall(engine.$, registry, incoming, run)
    expect(answer.exitCode).toBe(1)
    expect(answer.text).toContain("was last worked on in 'shop-1'")
    expect([...engine.files]).toEqual(before)
  }
})

test('the coordinator never takes the folder for a value of the person', async () => {
  const engine = makeCaller(worked('other', { end: '2026-01-02T03:04:05+00:00' }))
  const answer = await call(engine, changing("the person's values"))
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
  expect((await call(engine, answering({ kind: 'failed', text: 'y'.repeat(60_000) }))).exitCode).toBe(1)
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
  const [path = '', ...others] = faultsIn(engine)
  expect(others).toEqual([])
  const { report } = JSON.parse(engine.files.get(path) ?? '') as Issue
  expect(report.where).toMatchObject({ event: 'tool.call', operation: 'planted', tool: 'mcp__orchestra__planted' })
})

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

test('a call that was stopped before it took the folder does not run, and says that it was stopped', async () => {
  const engine = makeCaller(worked('other', { end: '2026-01-02T03:04:05+00:00' }))
  const registry = { operations: [changing('the work')], holds: [] }
  const given = { ...run, signal: AbortSignal.abort() }
  const answer = await answerCall(engine.$, registry, callOf('planted', 'person'), given)
  expect(answer).toEqual({ text: workTexts.stopped, exitCode: 1 })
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
  const agreed = [['passOnce', 'the person agreed']] as const
  expect(await typed(worked(me), [...agreed] as [string, unknown][], ran, [holding(true)])).toEqual(done)
  expect(await typed(worked(me), switchedOff, ran, [holding(true)])).toEqual(done)
  const taken = await typed(worked('other', { end: '2026-01-02T03:04:05+00:00' }), [], changing('the work'))
  expect(taken.exitCode).toBe(0)
  expect(taken.text).toEndWith('done')
})

test('in a work of a later orchestra no call that changes the work runs, though this conversation is named for it', async () => {
  const path = `${data}/shop/work.json`
  const { $, files, steps, state } = makeCaller({
    files: { ...worked(me).files, [path]: JSON.stringify({ ...recorded, format: 2, pluginVersion: '1.4.0' }) },
  })
  const before = [...files]
  for (const [name, input] of [
    ['override', { reason: 'yes' }],
    ['config', { set: { gate: 'make' } }],
  ] as const) {
    const { text, exitCode } = await answerCall($, makeRegistry($), callOf(name, 'person', input), run)
    expect(exitCode).toBe(1)
    expect(text).toContain('This work was written by orchestra 1.4.0. Update orchestra to go on with it.')
  }
  expect(state.get('passOnce')).toBeUndefined()
  expect([steps, [...files]]).toEqual([[], before])
})

test('a held log ends a call with 1 and its name, said once, wherever the dispatch writes a line', async () => {
  const log = `${data}/shop/log/0001.jsonl`
  const ended = { end: '2026-01-02T03:04:05+00:00' }
  const agreed: [string, unknown] = ['passOnce', 'the person agreed']
  const cases: [string, Given, [string, unknown][], Operation, Hold[]][] = [
    ['done', worked('other', ended), [], changing('the work'), []],
    ['Orchestra refused', worked(me), [], ran, [holding(false)]],
    ['done', worked(me), [agreed], ran, [holding(true), holding(true)]],
    ['done', worked(me), switchedOff, ran, [holding(true)]],
    // An operation that names the file for a line of its own.
    [
      storeTexts.held(log),
      worked(me),
      [agreed],
      answering({ kind: 'failed', text: storeTexts.held(log) }),
      [holding(true)],
    ],
  ]
  for (const [said, given, state, operation, holds] of cases) {
    const engine = makeCaller(given)
    for (const [key, value] of state) engine.state.set(key, value)
    engine.holdFile(log, 'EPERM', 1000)
    const { text, exitCode } = await call(engine, operation, holds, 'person')
    expect(exitCode, said).toBe(1)
    expect(text).toContain(said)
    expect(text.split(storeTexts.held(log))).toHaveLength(2)
  }
})

test('a held record of the work ends a call with 1 and its name, since it lacks this conversation', async () => {
  const path = `${data}/shop/work.json`
  const engine = makeCaller(worked('other'))
  engine.holdFile(path, 'EPERM', 1000)
  engine.state.set('folderYes', {
    workspaceKey: held.slice(`${data}/held/`.length, -'.json'.length),
    conversation: 'other',
  })
  const { text, exitCode } = await call(engine, changing('the work'), [], 'person')
  expect(exitCode).toBe(1)
  expect(text).toContain('done')
  expect(text.split(storeTexts.held(path))).toHaveLength(2)

  engine.holdFile(path, 'EPERM', 0)
  expect((await call(engine, changing('the work'), [], 'person')).exitCode).toBe(0)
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
  const sentOn = { reason: 'git', at: recorded.createdAt }
  full.files.set(path, JSON.stringify({ ...(JSON.parse(full.files.get(path) ?? '') as Work), sentOn }))
  const untaken = await call(full, changing('the work'), [], 'person')
  expect(full.files.get(held)).toContain(me)
  expect(untaken.exitCode).toBe(1)
  expect(untaken.text).toStartWith("'shop' was last worked on in 'shop-1'")
  expect(logged(full)).toContain('wentOn')
})

/** What stands in the state once `unchecked` was typed. */
const switchedOff: [string, unknown][] = [
  ['heldWork', 'shop'],
  ['uncheckedSession', 'shop-1'],
]

// Holds and sections

const holding = (isPassable: boolean): Hold => ({
  name: 'planted hold',
  ask: () => Promise.resolve({ reason: 'The week is used up.', instead: null, isPassable }),
})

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
  engine.state.set('passOnce', 'the person agreed')
  const codes: number[] = []
  for (const [caller, isPassable] of [
    ['agent', true],
    ['coordinator', true],
    ['coordinator', true],
  ] as const) {
    codes.push((await call(engine, ran, [holding(isPassable)], caller)).exitCode)
  }
  expect(codes).toEqual([1, 0, 1])
  expect(logged(engine)).toEqual(['refused', 'overridden', 'refused'])
})

test('a script is not told of a pass, which would end with its process', async () => {
  for (const [origin, isTold] of [
    ['sdk', false],
    ['composer', true],
  ] as const) {
    const registry: Registry = { operations: [ran], holds: [holding(true)] }
    const { text } = await answerCall(makeCaller().$, registry, { ...callOf(ran.name, 'person'), origin }, run)
    expect(text.includes('/orchestra:do override')).toBe(isTold)
  }
})

test('one override passes every hold of a call, and is used up by one that stays refused', async () => {
  const engine = makeCaller(worked(me))
  engine.state.set('passOnce', 'the person agreed')
  const other: Hold = {
    name: 'another hold',
    ask: () => Promise.resolve({ reason: 'The folder is shut.', instead: null, isPassable: false }),
  }
  const { text } = await call(engine, ran, [holding(true), other])
  expect(text).toContain('The folder is shut.')
  expect(engine.state.get('passOnce')).toBeNull()
  expect(logged(engine)).toEqual(['refused'])
  engine.state.set('passOnce', 'the person agreed')
  expect(await call(engine, ran, [holding(true), holding(true)])).toEqual(done)
  expect(engine.state.get('passOnce')).toBeNull()
  expect(logged(engine)).toEqual(['refused', 'overridden', 'overridden'])
})

test('each way a call of the coordinator can stay refused uses up the pass', async () => {
  const refusal = { reason: 'The name is taken.', instead: null, isPassable: false } as const
  const cases: [Given, Operation, Hold[]][] = [
    [{}, { ...ran, callers: ['person'] }, []],
    [worked('other'), changing('the work'), []],
    [worked(me), answering({ kind: 'refused', refusal }), []],
    [worked(me), ran, [holding(false)]],
  ]
  for (const [given, operation, holds] of cases) {
    const engine = makeCaller(given)
    engine.state.set('passOnce', 'the person agreed')
    expect((await call(engine, operation, holds)).exitCode).toBe(1)
    expect(engine.state.get('passOnce')).toBeNull()
  }
})

test('a refused path that holds a key lands in the log, and in the answer, with the key taken out', async () => {
  const engine = makeCaller(worked(me))
  // Put together as the test runs, so that no scanner takes this file for a leak.
  const key = ['ghp', 'Zq7Rw2Lx9Tb4'.repeat(3)].join('_')
  const reason = `"paths[0]" names "docs/${key}.md", and an agent on the job "research" changes no file.`
  const refusal = { reason, instead: null, isPassable: false } as const
  const { text, exitCode } = await call(engine, answering({ kind: 'refused', refusal }))
  const log = [...engine.files].filter(([path]) => path.includes('/log/')).map(([, lines]) => lines)
  const [line = ''] = log.join('').trim().split('\n')
  expect([exitCode, (JSON.parse(line) as { reason: string }).reason]).toEqual([1, reason.replace(key, '[a secret]')])
  expect([...log, text].join('\n')).not.toContain(key)
})

test('a passed refusal that holds a key lands in the log, and before the person, with the key taken out', async () => {
  // Put together as the test runs, so that no scanner takes this file for a leak.
  const key = ['ghp', 'Zq7Rw2Lx9Tb4'.repeat(3)].join('_')
  const quoting: Hold = {
    name: 'planted hold',
    ask: () => Promise.resolve({ reason: `"paths[0]" names "docs/${key}.md".`, instead: null, isPassable: true }),
  }
  const given: [string, unknown][][] = [switchedOff, [['passOnce', `the person agreed to ${key}`]]]
  for (const state of given) {
    const engine = makeCaller(worked(me))
    for (const [name, value] of state) engine.state.set(name, value)
    expect((await call(engine, ran, [quoting])).exitCode).toBe(0)
    const log = [...engine.files].filter(([path]) => path.includes('/log/')).map(([, lines]) => lines)
    expect(log.join('')).toContain('[a secret]')
    expect([...log, ...engine.logged.map(({ text }) => text)].join('\n')).not.toContain(key)
  }
})

test('an unchecked session passes each refusal that may be passed, and no other, and logs every one', async () => {
  const engine = makeCaller(worked(me))
  for (const [key, value] of switchedOff) engine.state.set(key, value)
  expect((await call(engine, ran, [holding(true)])).exitCode).toBe(0)
  expect((await call(engine, ran, [holding(true), holding(true)], 'agent')).exitCode).toBe(0)
  expect((await call(engine, ran, [holding(false)])).exitCode).toBe(1)
  const refusal = { reason: 'The name is taken.', instead: null, isPassable: false } as const
  expect((await call(engine, answering({ kind: 'refused', refusal }))).exitCode).toBe(1)
  expect(logged(engine)).toEqual(['unchecked', 'unchecked', 'unchecked', 'refused', 'refused'])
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
  expect(text).toContain('- set: an object, typed as JSON in single quotes, with \\n for a line break. ')
  // A list that may be null is no list whose entries may be.
  const report = await answerTyped($, makeRegistry($), 'report ?', 'composer', run)
  expect(report.text).toContain('- notTested: a list, each a text, or null, typed as JSON')
})

test('the fields of an operation show a list as it can be typed', async () => {
  const { $ } = makeCaller()
  const { text } = await answerTyped($, makeRegistry($), 'open ?', 'composer', run)
  const example = /a list as name=(.*):$/m.exec(text)?.[1] ?? ''
  const input = findOperation(makeRegistry($), 'open')?.input ?? null
  expect(readTyped(`open request=${example}`, () => input)).toMatchObject({ input: { request: ['one', 'two'] } })
})

test('a key typed where the operation belongs stands in no answer', async () => {
  const { $ } = makeCaller()
  // Put together as the test runs, so that no scanner takes this file for a leak.
  const key = ['ghp', 'Zq7Rw2Lx9Tb4'.repeat(3)].join('_')
  for (const typed of [key, `key=${key}`, `${key} ?`]) {
    const answer = await answerTyped($, makeRegistry($), typed, 'sdk', run)
    expect(answer).toEqual({
      text: 'Orchestra has no such operation; type /orchestra:do to see those it has.',
      exitCode: 2,
    })
  }
})

test('a quote that is never closed ends the call with 2 and the place of the mistake', async () => {
  const engine = makeCaller()
  const before = [...engine.files]
  const { text, exitCode } = await answerTyped(engine.$, makeRegistry(engine.$), 'open work="shop', 'composer', run)
  expect(exitCode).toBe(2)
  expect(text).toMatch(/"open" did not run.*"work" is never closed \(character \d+ after/)
  expect([...engine.files]).toEqual(before)
})
