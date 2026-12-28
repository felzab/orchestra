import type { EngineInterface } from 'claude-code'
import { expect, test } from 'claude-code/testing'
import { StepFailed } from '../mod/core/fault.ts'
import { readTyped } from '../mod/core/fields.ts'
import type { Issue } from '../mod/core/records.ts'
import type { JsonObject, Operation, Outcome, Refusal, Touch } from '../mod/core/types.ts'
import { answerCall, answerTyped } from '../mod/ops/do.ts'
import { findOperation, makeRegistry, type Registry } from '../mod/ops/registry.ts'
import { printSections } from '../mod/ops/sections.ts'
import { claimTexts } from '../mod/text/claims.ts'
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
    path.includes(part) ? Promise.reject(new Error(`orchestra: $.fs.write(${path}) failed: ENOSPC`)) : engine.$.fs.write(path, text)
  return { ...engine, $: { ...engine.$, fs: { ...engine.$.fs, write } } as unknown as EngineInterface }
}

const usedUp = { reason: 'The week is used up.', instead: null, isPassable: true } as const
const forGood = { kind: 'refused', refusal: { reason: 'The folder is shut.', instead: null, isPassable: false } } as const

/** An operation that refuses a call of the work `shop` for `usedUp` and for these, and ends so where a pass lets it go on. */
const refusing = (others: readonly Refusal[] = [], outcome: Outcome = { kind: 'ran', text: 'done' }): Operation =>
  planted(() => Promise.resolve({ kind: 'refused', refusal: usedUp, others, work: 'shop', goOn: () => Promise.resolve(outcome) }))

// Who calls

test('a handler learns who called and what was given', async () => {
  const seen: unknown[] = []
  const operation = planted(({ caller, agentId, origin, isTyped }) => {
    seen.push([caller, agentId, origin, isTyped])
    return Promise.resolve({ kind: 'ran', text: '' })
  })
  for (const caller of callers) await call(makeCaller(), operation, caller)
  expect(seen).toEqual([
    ['coordinator', null, null, false],
    ['agent', 'a0000000000000001', null, false],
    ['person', null, 'composer', true],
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
  // A claim's own sentence sends the agent to the coordinator, so nothing says it once more.
  const claimed = { reason: claimTexts.held('a.txt', 'S2-BUILD'), instead: null, isPassable: true }
  expect(commandStrings.refused('Edit', claimed, 'agent').match(/message the coordinator/g)).toHaveLength(1)
})

// The fields

test('a call with a wrong field changes nothing and ends with 2', async () => {
  const { operations } = makeRegistry(makeCaller().$)
  for (const { name, input } of operations.filter(({ namesMisfits }) => namesMisfits !== true)) {
    const rights: Readonly<Record<string, JsonObject>> = {
      open: { work: 'shop' },
      override: { reason: 'why' },
      brief: { item: 'S1', job: 'build' },
    }
    const right = rights[name] ?? {}
    const wrong: [string, JsonObject][] = [['no-such-field', { ...right, 'no-such-field': 1 }]]
    for (const field of Object.keys(input.properties)) wrong.push([field, { ...right, [field]: 0.5 }])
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
    const { text, exitCode } = await call(engine, changing(changes), 'person')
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
  await call(engine, changing('the work'), 'person')
  await call(engine, changing('the work'), 'person')
  expect(logged(engine)).toEqual(['wentOn'])
})

test('the waits for a held file fit into the time Claude Code gives the call', async () => {
  for (const remainingMs of [10_000, 40_000]) {
    const engine = makeCaller(worked('other', { end: '2026-01-02T03:04:05+00:00' }))
    engine.holdFile(held, 'EPERM', 10_000)
    const start = await engine.$.clock.now()
    const registry = { operations: [changing('the work')] }
    const answer = await answerCall(engine.$, registry, callOf('planted', 'person'), {
      ...run,
      budget: { remainingMs },
    })
    expect(answer).toEqual({ text: workTexts.notTaken(held), exitCode: 1 })
    expect((await engine.$.clock.now()) - start).toBeLessThan(remainingMs * 0.8)
  }
})

test('what nobody typed is declined beside a session without an end', async () => {
  const script = { ...callOf('planted', 'person'), origin: 'sdk' }
  const own = callOf('planted', 'coordinator')
  for (const incoming of [script, own]) {
    const engine = makeCaller(worked('other'))
    const before = [...engine.files]
    const registry: Registry = { operations: [changing('the work')] }
    const answer = await answerCall(engine.$, registry, incoming, run)
    expect(answer.exitCode).toBe(1)
    expect(answer.text).toContain("was last worked on in the conversation 'shop-1'")
    expect([...engine.files]).toEqual(before)
  }
})

// An answer too long to show

test('a long answer of a typed command ends behind a whole line with "and more", and one of a tool stays whole', async () => {
  const line = `${'x'.repeat(99)}\n`
  const cases = [
    ['line by line', line.repeat(600), `${line.repeat(499)}and more`],
    ['one long line', 'x'.repeat(60_000), `${'x'.repeat(49_991)}\nand more`],
    ['just short enough', 'x'.repeat(50_000), 'x'.repeat(50_000)],
  ] as const
  for (const [name, text, shown] of cases) {
    const engine = makeCaller()
    const operation = { ...answering({ kind: 'ran', text }), callers: callers }
    const before = [...engine.files.keys()]
    expect((await call(engine, operation, 'person')).text === shown, name).toBe(true)
    expect((await call(engine, operation)).text === text, name).toBe(true)
    expect([...engine.files.keys()]).toEqual(before)
  }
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

test('what breaks before the operation begins names its step too', async () => {
  const homeless = makeCaller({ env: {} })
  expect((await call(homeless, ran)).text).toContain("It broke at this step: find orchestra's folders.")
  const beside = makeCaller(worked('other', { end: '2026-01-02T03:04:05+00:00' }))
  const full = onFullDisk(beside, '/held/')
  expect((await call(full, changing('the work'), 'person')).text).toContain('at this step: take the folder.')
})

test('the person hears once of a fault in a call whose answer goes to a model', async () => {
  for (const caller of callers) {
    const engine = makeCaller()
    const breaks = planted(broken)
    for (let round = 0; round < 2; round += 1) await call(engine, breaks, caller)
    expect(shownIn(engine), caller).toHaveLength(caller === 'person' ? 0 : 1)
  }
  const withPart = makeCaller()
  const prints = planted(async (asked) => {
    const text = await printSections(withPart.$, asked, 'planted', [{ name: 'broken part', lines: broken }])
    return { kind: 'ran', text }
  })
  await call(withPart, prints)
  expect(shownIn(withPart)).toHaveLength(1)
})

test('a call that Claude Code has given up on is no fault, wherever it broke', async () => {
  for (const where of ['handler', 'part']) {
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
    const registry = { operations: [operation] }
    const given = { ...run, signal: stop.signal }
    const answer = await answerCall(engine.$, registry, callOf('planted', 'coordinator'), given)
    expect(answer, where).toEqual({ text: faultTexts.stopped, exitCode: 1 })
    expect([faultsIn(engine), shownIn(engine)], where).toEqual([[], []])
  }
})

test('each way a call can stay refused prints no recipe, is no fault and uses up the pass', async () => {
  const cases: [Given, Operation][] = [
    [{}, { ...ran, callers: ['person'] }],
    [worked('other'), changing('the work')],
    [worked(me), answering(forGood)],
    [worked(me), refusing([forGood.refusal])],
  ]
  for (const [given, operation] of cases) {
    const engine = makeCaller(given)
    engine.state.set('passOnce', 'the person agreed')
    const { text, exitCode } = await call(engine, operation)
    expect(exitCode).toBe(1)
    expect(text).toStartWith('Orchestra refused "planted".')
    expect(text).not.toContain('Do the first thing.')
    expect([engine.state.get('passOnce'), faultsIn(engine)]).toEqual([null, []])
  }
})

test('a log that cannot be written takes nothing from a call, and the person is shown beside its answer what was not saved', async () => {
  const engine = onFullDisk(makeCaller(worked(me)), '/log/')
  const answer = await call(engine, answering(forGood), 'person')
  expect(answer).toEqual({ text: 'Orchestra refused "planted". The folder is shut.', exitCode: 1 })
  // The call itself did not break off, and stays refused also once there is space.
  expect([shownIn(engine), faultsIn(engine)]).toEqual([[faultTexts.full(null)], []])
})

test('on a full disk the agents can still be stopped by hand, and an agent still gives its report', async () => {
  const engine = onFullDisk(makeCaller(worked(me)), '/')
  const { operations } = makeRegistry(engine.$)
  const stopped = await answerCall(engine.$, { operations }, callOf('stop', 'coordinator'), run)
  const { byHand = [] } = findOperation({ operations }, 'report') ?? {}
  const unfiled = planted(() => engine.$.fs.write('/a', '').then(() => ({ kind: 'ran', text: '' })))
  const filed = await call(engine, { ...unfiled, byHand }, 'agent')
  for (const [{ text }, says] of [
    [stopped, "with Claude Code's own TaskStop"],
    [filed, 'End your turn with your report as your final text'],
  ] as const) {
    expect([text.includes(faultTexts.full(null)), text.includes(says)], text).toEqual([true, true])
  }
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
  const cases: [string, Given, [string, unknown][], Operation][] = [
    ['done', worked('other', ended), [], changing('the work')],
    ['Orchestra refused', worked(me), [], answering(forGood)],
    ['done', worked(me), [agreed], refusing([usedUp])],
    ['done', worked(me), switchedOff, refusing()],
    // An operation that names the file for a line of its own.
    [storeTexts.held(log), worked(me), [agreed], refusing([], { kind: 'failed', text: storeTexts.held(log) })],
  ]
  for (const [said, given, state, operation] of cases) {
    const engine = makeCaller(given)
    for (const [key, value] of state) engine.state.set(key, value)
    engine.holdFile(log, 'EPERM', 1000)
    const { text, exitCode } = await call(engine, operation, 'person')
    expect(exitCode, said).toBe(1)
    expect(text).toContain(said)
    expect(text.split(storeTexts.held(log))).toHaveLength(2)
  }
})

/** What stands in the state once `unchecked` was typed. */
const switchedOff: [string, unknown][] = [
  ['heldWork', 'shop'],
  ['uncheckedSession', 'shop-1'],
]

// The refusals of a handler

test('one override passes no refusal of a call that one of them refuses for good, and is used up by it', async () => {
  const engine = makeCaller(worked(me))
  engine.state.set('passOnce', 'the person agreed')
  const { text } = await call(engine, refusing([forGood.refusal]))
  expect(text).toContain('The folder is shut.')
  expect(engine.state.get('passOnce')).toBeNull()
  expect(logged(engine)).toEqual(['refused'])
})

test('an unchecked session passes and logs each refusal of a call at once, also of an agent', async () => {
  const engine = makeCaller(worked(me))
  for (const [key, value] of switchedOff) engine.state.set(key, value)
  expect((await call(engine, refusing([usedUp]), 'agent')).exitCode).toBe(0)
  expect(logged(engine)).toEqual(['unchecked', 'unchecked'])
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
  // A text with a form says what it takes in its description's words, once.
  const show = await answerTyped($, makeRegistry($), 'show ?', 'composer', run)
  expect(show.text.match(/the id of a page/gi)).toHaveLength(1)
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
