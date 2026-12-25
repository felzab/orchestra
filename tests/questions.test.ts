import type { EngineInterface, ToolCallInput, ToolCallResult } from 'claude-code'
import { expect, test } from 'claude-code/testing'
import { matchQuestion } from '../mod/core/questions.ts'
import type { Session } from '../mod/core/records.ts'
import { timeAt } from '../mod/core/time.ts'
import type { JsonObject } from '../mod/core/types.ts'
import { answerAsk } from '../mod/events/questions.ts'
import { makeScope } from '../mod/events/session.ts'
import { changeEntry, openEntry, readOpen } from '../mod/io/ledger.ts'
import {
  closeByRuling,
  holdForPerson,
  leaveUnanswered,
  type PersonQuestion,
  readForPerson,
} from '../mod/io/questions.ts'
import { answerCall } from '../mod/ops/do.ts'
import { makeRegistry } from '../mod/ops/registry.ts'
import { dialogTexts } from '../mod/text/dialog.ts'
import { planReadingTexts } from '../mod/text/plan-reading.ts'
import { secretStrings } from '../mod/text/secrets.ts'
import { agentFiles, callOf, cutAt, data, held, inProject, makeCaller, me, run, worked } from './caller.ts'

const now = Date.UTC(2026, 0, 2, 3, 4, 5)
const sketch = '\n\n+------+\n| Blue |\n+------+'

const asked = (question: string, note: string | null = null): PersonQuestion => ({
  question,
  options: ['Yes', 'No'],
  recommended: 'Yes',
  note,
})

test('a question is found by its text, also where a sketch stands below it, and by no other text', () => {
  const entries = [
    { holder: 'coordinator', text: 'Is it blue?' },
    { holder: 'person', text: '' },
    { holder: 'person', text: 'Is it' },
    { holder: 'person', text: 'Is it blue?' },
    { holder: 'person', text: 'Is it blue?\nIt was red.' },
    { holder: 'person', text: `Is it round?${sketch}` },
    { holder: 'person', text: 'Is it round?' },
  ].map((entry, place) => ({ ...entry, id: `L-${String(place + 1)}`, at: timeAt(now), kind: 'question' }))
  const cases: readonly (readonly [string, string | null, number?])[] = [
    ['Is it blue?', 'L-4'],
    [`Is it blue? \r\n${sketch}`, 'L-4'],
    [`Is it blue?\nIt was red.${sketch}`, 'L-5'],
    ['Is it round?', 'L-7'],
    // Asked with the sketch first, and now without it.
    ['Is it round?', 'L-6', 6],
    ['Is it blue? And is it round?', null],
    ['Is it cheap?', null],
    ['', null],
  ]
  for (const [text, id, first] of cases) {
    expect([text, matchQuestion(entries.slice(0, first), text)?.id ?? null]).toEqual([text, id])
  }
})

test('open questions the person answers are closed in one write, each with its ruling, and no other entry is', async () => {
  const { $, files, steps } = makeCaller({ now, ...worked(me) })
  const scope = await makeScope($, run)
  await openEntry($, scope, { kind: 'question', text: 'Is it blue?', holder: 'coordinator', agent: 'CART' })
  for (const text of ['Is it cold?', 'Is it blue?', 'Is it round?', 'Is it cheap?']) {
    await holdForPerson($, scope, asked(text))
  }
  expect((await readForPerson($, scope)).items.map(({ id }) => id)).toEqual(['L-2', 'L-3', 'L-4', 'L-5'])

  const ledger = `${data}/shop/ledger/0001.jsonl`
  const writes = (): number => steps.filter((step) => step.endsWith(` ${ledger}`)).length
  const before = writes()
  const answered = [3, 4, 5].map((place) => ({ id: `L-${String(place)}`, ruling: place + 4 }))
  expect(await closeByRuling($, scope, answered)).toEqual({ kind: 'written' })
  expect(writes() - before).toBe(1)
  expect((await readForPerson($, scope)).items.map(({ id }) => id)).toEqual(['L-2'])
  expect((await readOpen($, scope)).items.map(({ id }) => id)).toEqual(['L-1', 'L-2'])
  const lines = (files.get(ledger) ?? '').trim().split('\n').slice(-3)
  expect(lines.map((line) => JSON.parse(line) as unknown)).toEqual(
    answered.map(({ id, ruling }) => ({
      id,
      at: timeAt(now),
      event: 'close',
      how: 'answered',
      evidence: `ruling ${String(ruling)}`,
    })),
  )
})

test('a finding the person leaves as it is stays open as theirs, by the option named for it alone, and by any other answer it closes', async () => {
  const [question, leaves] = ['The till rounds down.\nShall it be mended?', 'Leave it']
  const at = timeAt(now)
  const found = { kind: 'finding', text: 'The sum is off.', class: 'important', harm: 'A sale is lost.', likelihood: 'low' }
  const ledger = `${data}/shop/ledger/0001.jsonl`
  const planning = JSON.parse(worked(me, { name: 'shop-plan' }).files?.[`${data}/shop/work.json`] ?? '') as object
  // What each call of `settle` names in `leaves`, and what the person answers.
  const cases: readonly (readonly [string, readonly (string | null)[], string, isLeft: boolean])[] = [
    ['that option', [leaves], leaves, true],
    ['that option with its mark in the dialog', [leaves], 'Leave it (Recommended)', true],
    ['that option with its mark in the ledger', ['Leave it (recommended)'], leaves, true],
    ['the other option', [leaves], 'Mend it', false],
    ['words of their own', [leaves], 'Leave it until May', false],
    ['no option was named', [null], leaves, false],
    ['none was named when it was asked again', [leaves, null], leaves, false],
  ]
  for (const [name, asks, answer, isLeft] of cases) {
    const mine = worked(me)
    const files = {
      ...mine.files,
      [`${data}/shop/work.json`]: JSON.stringify({ ...planning, kind: 'plan' }),
      [`${data}/shop/request.md`]: '',
      [ledger]: `${JSON.stringify({ id: 'L-1', at, event: 'open', holder: 'coordinator', ...found })}\n`,
    }
    const engine = inProject(makeCaller({ now, files }))
    engine.state.set('heldWork', 'shop')
    const $ = { ...engine.$, agent: { list: () => Promise.resolve([]) }, plugin: { name: 'orchestra', root: '/plugin' } } as unknown as EngineInterface
    const call = (operation: string, input: JsonObject = {}) => answerCall($, makeRegistry($), callOf(operation, 'coordinator', input), run)
    const scope = await makeScope($, run)
    for (const one of asks) {
      const options = ['Mend it', one ?? leaves]
      const ask = { id: 'L-1', text: question, options, recommended: 'Mend it', ...(one === null ? {} : { leaves: one }) }
      expect([name, (await call('settle', { ask: [ask] })).exitCode]).toEqual([name, 0])
      // Asked once more it is a finding first, as where a later report names it again.
      if (one !== asks.at(-1)) await changeEntry($, scope, 'L-1', { kind: 'finding' })
    }
    const e = { tool: 'AskUserQuestion', questions: [{ question, options: [{ label: 'Mend it' }, { label: answer }] }] }
    const goOn = () => Promise.resolve({ result: { answers: { [question]: answer } } } as unknown as ToolCallResult)
    const { context } = await answerAsk($, e as unknown as ToolCallInput, { ...run, goOn }, { plugin: 'engine' })
    expect([name, context]).toEqual([name, [dialogTexts.recorded([1]), ...(isLeft ? [] : [dialogTexts.finding('L-1', 1)])]])
    const { items } = await readOpen($, scope)
    expect([name, items]).toMatchObject([name, isLeft ? [{ id: 'L-1', holder: 'person', ruling: 1, ...found }] : []])
    // Its entry says what came of the answer, so the plan is asked for no more than that.
    expect([name, (await call('plan-show')).text.includes('ruling 1')]).toEqual([name, !isLeft])
  }
})

test('a question left open again keeps its one entry, with every note and with what is offered now', async () => {
  // Made up and put together as the test runs, so that no scanner takes this file for a leak.
  const key = ['ghp', 'Zq7Rw2Lx9Tb4'.repeat(3)].join('_')
  const { $, files, steps } = makeCaller({ now, ...worked(me) })
  const scope = await makeScope($, run)
  const question = `Is ${key} still in use?`
  const at = timeAt(now)
  const text = `Is ${secretStrings.removed} still in use?`
  const entry = { id: 'L-1', at, kind: 'question', text, holder: 'person', options: ['Yes', 'No'], recommended: 'Yes' }
  const opened = { kind: 'opened', id: 'L-1', isMasked: false, fault: null }
  const read = async () => (await readForPerson($, scope)).items

  // Two at once open one entry. A key in the question is none of the person's words.
  const held = await Promise.all([1, 2].map(() => holdForPerson($, scope, asked(question))))
  expect(held).toEqual([opened, opened])
  for (const note of ['It costs 3.', 'It costs 3.']) await holdForPerson($, scope, asked(question, note))
  expect(await read()).toEqual([{ ...entry, note: 'It costs 3.' }])

  const left = { ...asked(`${question}${sketch}`, `Ask Bo, not ${key}.`), options: ['Now', 'Later'], recommended: 'Now' }
  expect(await leaveUnanswered($, scope, left)).toEqual({ ...opened, isMasked: true })
  const note = `It costs 3.\nAsk Bo, not ${secretStrings.removed}.`
  const renewed = { ...entry, options: ['Now', 'Later'], recommended: 'Now', note }
  expect(await read()).toEqual([{ ...renewed, askedAt: at }])

  // Held back while the person is away, so it counts as not put to them. The same once more writes nothing.
  await holdForPerson($, scope, { ...left, note: 'It costs 3.' })
  expect(await read()).toEqual([renewed])
  const before = steps.length
  await holdForPerson($, scope, left)
  expect(steps).toHaveLength(before)

  await leaveUnanswered($, scope, { question: 'Is it round?', options: [], recommended: null, note: null })
  expect((await read()).slice(1)).toEqual([
    { id: 'L-2', at, kind: 'question', text: 'Is it round?', holder: 'person', options: [], askedAt: at },
  ])
  expect([...files.values()].join('\n')).not.toContain(key)
})

test('while the ledger cannot be read, no second entry is opened for a question that may stand there', async () => {
  const { $, files } = makeCaller({ now, ...worked(me) })
  const scope = await makeScope($, run)
  await holdForPerson($, scope, asked('Is it blue?'))
  const before = [...files]
  // Another program holds the file for the first reading alone.
  let isHeld = true
  const readFile = (path: string): Promise<string> => {
    if (!isHeld || !path.includes('/ledger/')) return $.fs.read(path)
    isHeld = false
    return Promise.reject(new Error('EBUSY: resource busy, open failed: EBUSY'))
  }
  const shut = { ...$, fs: { ...$.fs, read: readFile } } as EngineInterface
  expect(await holdForPerson(shut, scope, asked('Is it blue?'))).toMatchObject({ kind: 'unreadable' })
  expect([...files]).toEqual(before)
})

test('a dialog waits once for a report nobody judged, for the reading of the requirements and for an item that can begin, and opens where it is asked again', async () => {
  const item = (id: string, change: object = {}) => ({ id, title: id, paths: [`src/${id}.ts`], requirements: [], premises: [], ...change })
  const report = { [`${data}/shop/reports/S1-BUILD.1.json`]: '{}' }
  const isOut = agentFiles('a1', 'S1-BUILD', { state: 'reported', rounds: 1 })
  const plan = (...items: readonly object[]) => ({ [`${data}/shop/plan.json`]: JSON.stringify({ format: 1, sessions: [], items }) })
  const unjudged = { name: 'S1-BUILD', round: 1 }
  const both = { ...isOut, ...report, ...plan(item('S1'), item('S2'), item('S3', { after: ['S2'] })) }
  const stopped = { stoppedAt: timeAt(now) }
  interface Setting {
    readonly session?: Partial<Session>
    readonly isSetUp?: boolean
    readonly plugin?: string
    /** How much of the week is used. */
    readonly percentUsed?: number
  }
  const cases: readonly (readonly [string, Readonly<Record<string, string>>, string | null, Setting?])[] = [
    ['both', both, dialogTexts.notYet([unjudged], ['S2'])],
    ['a report alone', { ...isOut, ...report }, dialogTexts.notYet([unjudged], [])],
    ['an item alone', plan(item('S2')), dialogTexts.notYet([], ['S2'])],
    ['the requirements nobody read', plan(item('S1'), item('S2')), dialogTexts.notYet([], [], [planReadingTexts.due]), { session: { way: 'thorough' } }],
    ['the same behind the stop of the person', plan(item('S1'), item('S2')), null, { session: { way: 'thorough', ...stopped } }],
    ['the same while the week holds', plan(item('S1'), item('S2')), null, { session: { way: 'thorough' }, percentUsed: 100 }],
    ['nothing', plan(item('S2', { dropped: 'Nobody needs it.' })), null],
    ['an item behind the stop of the person', plan(item('S2')), null, { session: stopped }],
    ["the set-up's own dialog", both, null, { isSetUp: true }],
    ['a dialog of another plugin', both, null, { plugin: 'other' }],
  ]
  for (const [name, files, first, { session = {}, isSetUp = false, plugin = 'engine', percentUsed } = {}] of cases) {
    const mine = worked(me, { ...cutAt('0a1b2c3'), ...session })
    const engine = inProject(makeCaller({ now, ...mine, files: { ...mine.files, ...files } }))
    engine.state.set('heldWork', 'shop')
    engine.state.set('setUpOpen', isSetUp)
    const rateLimits = percentUsed === undefined ? [] : [{ kind: 'seven_day', percentUsed, resetsAt: new Date(now + 3_600_000).toISOString() }]
    const usage = () => Promise.resolve({ context: {}, rateLimits, promptCache: {} })
    const $ = {
      ...engine.$,
      session: { ...engine.$.session, usage },
      agent: { list: () => Promise.resolve([]) },
      plugin: { name: 'orchestra', root: '/plugin' },
    } as unknown as EngineInterface
    const ask = async (): Promise<string | null> => {
      const e = { tool: 'AskUserQuestion', questions: [{ question: 'Is it blue?', options: [{ label: 'Yes' }] }] }
      const goOn = () => Promise.resolve({ result: { answers: { 'Is it blue?': 'Yes' } } } as unknown as ToolCallResult)
      return (await answerAsk($, e as unknown as ToolCallInput, { ...run, goOn }, { plugin })).deny ?? null
    }
    expect([name, await ask()]).toEqual([name, first])
    if (first === null) continue
    expect([name, await ask()]).toEqual([name, null])
    // What has come since is another state, and so is an item that can begin a second time.
    const put = (files: Readonly<Record<string, string>>): void => {
      for (const [path, text] of Object.entries(files)) engine.files.set(path, text)
    }
    put(plan(item('S9')))
    expect([name, await ask(), await ask()]).toEqual([name, dialogTexts.notYet([], ['S9']), null])
    // A state nothing changed in keeps its order, by which the end of a turn takes back its own note.
    const told = { plugin: 'orchestra', key: 'toldDue' } as const
    const before = [...((await $.state.get(told)).value ?? []), 'due ready S9']
    await $.state.set(told, before)
    expect([name, await ask(), (await $.state.get(told)).value]).toEqual([name, null, before])
    put(plan(item('S9', { dropped: 'Nobody needs it.' })))
    expect([name, await ask()]).toEqual([name, null])
    put(plan(item('S9')))
    expect([name, await ask(), await ask()]).toEqual([name, dialogTexts.notYet([], ['S9']), null])

    // The next work of the conversation gives its agents and items the same names.
    const next = (text: string): string => text.replaceAll('"shop"', '"till"').replaceAll('shop-1', 'till-1')
    for (const [path, text] of [...engine.files]) {
      if (path === held) engine.files.set(path, next(text))
      if (path.startsWith(`${data}/shop/`)) engine.files.set(path.replace(`${data}/shop/`, `${data}/till/`), next(text))
    }
    engine.state.set('heldWork', 'till')
    const left = first.includes(unjudged.name) ? [unjudged] : []
    expect([name, await ask(), await ask()]).toEqual([name, dialogTexts.notYet(left, ['S9']), null])
  }
})
