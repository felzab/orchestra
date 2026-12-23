import { expect, test } from 'claude-code/testing'
import { timeAt } from '../mod/core/time.ts'
import type { Scope } from '../mod/core/types.ts'
import { changeEntry, closeEntry, closeFixed, enter, openEntry, readOpen, reopenFixed } from '../mod/io/ledger.ts'
import { workTexts } from '../mod/text/work.ts'
import { type Engine, makeEngine } from './engine.ts'

const root = '/data/orchestra'
const ledger = `${root}/shop/ledger`
const now = Date.UTC(2026, 0, 2, 3, 4, 5)
const at = timeAt(now)

const session = (number: number, end: string | null) => ({
  number,
  name: `shop-${String(number)}`,
  branch: null,
  base: null,
  conversations: [],
  start: at,
  end,
  way: 'thorough',
  wayReason: null,
})
const work = (sessions: readonly object[]): string =>
  JSON.stringify({
    format: 1,
    name: 'shop',
    kind: 'build',
    workspace: '/shop',
    remote: null,
    pluginVersion: '1.0.0',
    createdAt: at,
    confirmed: at,
    end: null,
    sessions,
  })

const scopeOf = (conversation: string): Scope => ({
  place: {
    conversation,
    workspace: '/shop',
    workspaceKey: 'key',
    roots: { data: root, cache: '/cache/orchestra', passedOver: [] },
  },
  signal: new AbortController().signal,
  patience: { msLeft: 0 },
  whatBars: () => Promise.resolve(null),
})
const scope = scopeOf('me')

const held = (conversation: string): string => JSON.stringify({ conversation, title: null, work: 'shop' })

/** The work 'shop', held by this conversation in its first session, with the ledger's files given. */
function shopWith(ledgerFiles: Readonly<Record<string, string>> = {}): Engine {
  return makeEngine({
    now,
    files: {
      [`${root}/held/key.json`]: held('me'),
      [`${root}/shop/work.json`]: work([session(1, null)]),
      ...ledgerFiles,
    },
  })
}

const linesOf = (...lines: readonly object[]): string => lines.map((line) => `${JSON.stringify(line)}\n`).join('')

const linesIn = ({ files }: Engine, path: string): unknown[] =>
  (files.get(path) ?? '')
    .split('\n')
    .filter((line) => line !== '')
    .map((line) => JSON.parse(line) as unknown)

const dispatch = { kind: 'dispatch', text: 'Start CART.', holder: 'coordinator', trigger: 'slot', agent: 'CART' }

test('an entry opened, changed and closed stands in the ledger as the page has it, and is found by its agent', async () => {
  const engine = shopWith()
  const { $ } = engine
  await openEntry($, scope, { kind: 'step', text: 'Renew the certificate.', holder: 'person' })
  expect(await openEntry($, scope, dispatch)).toEqual({ kind: 'opened', id: 'L-2' })

  const { items } = await readOpen($, scope)
  const found = items.find((entry) => entry.kind === 'dispatch' && entry.agent === 'CART')
  expect(found).toEqual({ id: 'L-2', at, ...dispatch })

  expect(await changeEntry($, scope, 'L-2', { trigger: 'go-on' })).toEqual({ kind: 'written' })
  expect((await readOpen($, scope)).items.at(-1)).toEqual({ id: 'L-2', at, ...dispatch, trigger: 'go-on' })

  expect(await closeEntry($, scope, 'L-2', 'started', 'CART runs.')).toEqual({ kind: 'written' })
  expect((await readOpen($, scope)).items.map((entry) => entry.id)).toEqual(['L-1'])
  expect(linesIn(engine, `${ledger}/0001.jsonl`).slice(1)).toEqual([
    { id: 'L-2', at, event: 'open', ...dispatch },
    { id: 'L-2', at, event: 'change', trigger: 'go-on' },
    { id: 'L-2', at, event: 'close', how: 'started', evidence: 'CART runs.' },
  ])
})

test('two sessions of one work get different ids, the second from above every line of every segment', async () => {
  const engine = shopWith()
  const { $, files } = engine
  expect(await openEntry($, scope, dispatch)).toEqual({ kind: 'opened', id: 'L-1' })

  // The next session goes on in another conversation. The first segment holds a higher id by hand than the newest one,
  // which the next line goes into.
  files.set(`${root}/shop/work.json`, work([session(1, at), session(2, null)]))
  files.set(`${root}/held/key.json`, held('next'))
  const closing = { at, event: 'close', how: 'done', evidence: 'By hand.' }
  files.set(`${ledger}/0001.jsonl`, `${files.get(`${ledger}/0001.jsonl`) ?? ''}${linesOf({ id: 'L-7', ...closing })}`)
  files.set(`${ledger}/0002.jsonl`, linesOf({ id: 'L-1', ...closing }))
  expect(await openEntry($, scopeOf('next'), dispatch)).toEqual({ kind: 'opened', id: 'L-8' })
  expect(await openEntry($, scopeOf('next'), dispatch)).toEqual({ kind: 'opened', id: 'L-9' })
  expect(linesIn(engine, `${ledger}/0002.jsonl`)).toHaveLength(3)
})

test('a work whose record names another folder gets no entry', async () => {
  const record = JSON.stringify({ ...(JSON.parse(work([session(1, null)])) as object), workspace: '/elsewhere' })
  const engine = shopWith({ [`${root}/shop/work.json`]: record })
  const before = [...engine.files]
  expect(await openEntry(engine.$, scope, dispatch)).toBeNull()
  expect([...engine.files]).toEqual(before)
})

test('a line that does not fit the form is refused, and nothing is written', async () => {
  const engine = shopWith()
  const before = [...engine.files]
  await expect(closeEntry(engine.$, scope, 'L7', 'done', 'It is done.')).rejects.toThrow('"id"')
  await expect(changeEntry(engine.$, scope, '', { holder: 'person' })).rejects.toThrow('"id"')
  expect([...engine.files]).toEqual(before)
})

test('the writer gives the id, the time and the event of a line, whatever the caller passes on', async () => {
  const engine = shopWith()
  const { $ } = engine
  await openEntry($, scope, dispatch)
  // An entry as `readOpen` gives it, handed back with a field changed, and once with an `event` beside.
  const stale = { ...dispatch, id: 'L-1', at: '2020-01-01T00:00:00Z' }
  const reopened = { ...stale, trigger: 'go-on' }
  const changed = { ...stale, event: 'open', holder: 'person' }
  expect(await openEntry($, scope, reopened)).toEqual({ kind: 'opened', id: 'L-2' })
  expect(await changeEntry($, scope, 'L-2', changed)).toEqual({ kind: 'written' })
  expect(linesIn(engine, `${ledger}/0001.jsonl`).slice(1)).toEqual([
    { ...dispatch, id: 'L-2', at, event: 'open', trigger: 'go-on' },
    { ...dispatch, id: 'L-2', at, event: 'change', holder: 'person' },
  ])
  expect((await readOpen($, scope)).items.map((entry) => [entry.id, entry.holder])).toEqual([
    ['L-1', 'coordinator'],
    ['L-2', 'person'],
  ])
})

test('two entries opened at once get different ids', async () => {
  const { $ } = shopWith()
  const both = await Promise.all([openEntry($, scope, dispatch), openEntry($, scope, dispatch)])
  expect(both).toEqual([
    { kind: 'opened', id: 'L-1' },
    { kind: 'opened', id: 'L-2' },
  ])
})

test("an id opened twice is the first entry's, and a line that cannot be read keeps the next id from being given", async () => {
  const first = { id: 'L-1', at, event: 'open', kind: 'step', text: 'The first.', holder: 'person' }
  const engine = shopWith({
    [`${ledger}/0001.jsonl`]: linesOf(first, { ...first, text: 'The second.' }),
  })
  const { $, files } = engine
  expect((await readOpen($, scope)).items).toEqual([
    { id: 'L-1', at, kind: 'step', text: 'The first.', holder: 'person' },
  ])
  await closeEntry($, scope, 'L-1', 'done', 'It is done.')
  files.set(`${ledger}/0001.jsonl`, `${files.get(`${ledger}/0001.jsonl`) ?? ''}${linesOf(first)}`)
  expect((await readOpen($, scope)).items).toEqual([])

  files.set(`${ledger}/0002.jsonl`, '{"id":\n')
  const before = [...files]
  expect(await openEntry($, scope, dispatch)).toMatchObject({ kind: 'unreadable', file: { line: 1 } })
  expect([...files]).toEqual(before)
})

test('a conversation that does not hold the work writes nothing into its ledger and finds nothing open', async () => {
  const engine = shopWith({ [`${root}/held/key.json`]: held('other') })
  expect(await openEntry(engine.$, scope, dispatch)).toBe(null)
  expect(await closeEntry(engine.$, scope, 'L-1', 'done', 'It is done.')).toBe(null)
  expect(await readOpen(engine.$, scope)).toEqual({ items: [], unreadable: [] })
  expect(engine.steps).toEqual([])
})

test('with a work named, its own ledger is opened, read and closed, though the conversation holds another now', async () => {
  const engine = shopWith({
    [`${root}/held/key.json`]: JSON.stringify({ conversation: 'me', title: null, work: 'till' }),
    [`${root}/till/work.json`]: work([session(1, null)]),
  })
  expect(await openEntry(engine.$, scope, dispatch, 'shop')).toEqual({ kind: 'opened', id: 'L-1' })
  expect((await readOpen(engine.$, scope, 'shop')).items).toMatchObject([{ id: 'L-1', agent: 'CART' }])
  expect(await readOpen(engine.$, scope)).toEqual({ items: [], unreadable: [] })
  expect(await closeEntry(engine.$, scope, 'L-1', 'done', 'It is done.', 'shop')).toEqual({ kind: 'written' })
  expect((await readOpen(engine.$, scope, 'shop')).items).toEqual([])
  expect([...engine.files.keys()].filter((path) => path.startsWith(`${root}/till/ledger`))).toEqual([])
})

test('one call opens, changes and closes in one write, and where one line of it is wrong none stands', async () => {
  const first = { id: 'L-1', at, event: 'open', ...dispatch }
  const second = { ...first, id: 'L-2' }
  const engine = shopWith({ [`${ledger}/0001.jsonl`]: linesOf(first, second) })
  const { $ } = engine
  const step = { kind: 'step', text: 'Ask for the key.', holder: 'person' }
  const call = {
    open: [step, { ...step, text: 'Renew the certificate.' }],
    change: [{ id: 'L-1', fields: { trigger: 'go-on' } }],
    close: [{ id: 'L-2', how: 'done', evidence: 'By hand.' }],
  }
  await expect(enter($, scope, { ...call, close: [{ id: 'L2', how: 'done', evidence: '' }] })).rejects.toThrow('"id"')
  engine.holdFile(`${ledger}/0001.jsonl`, 'EPERM', 1)
  expect(await enter($, scope, call)).toMatchObject({ kind: 'held' })
  expect(linesIn(engine, `${ledger}/0001.jsonl`)).toHaveLength(2)

  expect(await enter($, scope, call)).toEqual({ kind: 'entered', ids: ['L-3', 'L-4'] })
  expect((await readOpen($, scope)).items.map(({ id, trigger, text }) => [id, trigger ?? text])).toEqual([
    ['L-1', 'go-on'],
    ['L-3', 'Ask for the key.'],
    ['L-4', 'Renew the certificate.'],
  ])
  expect(engine.steps.filter((one) => one.startsWith('rename'))).toHaveLength(1)
})

test('a change with null takes the time of the asking off, and no other field', async () => {
  const { $ } = shopWith()
  const question = { kind: 'question', text: 'Which colour?', holder: 'person', recommended: 'Red' }
  await openEntry($, scope, { ...question, askedAt: at })
  const openNow = async () => (await readOpen($, scope)).items
  expect(await openNow()).toEqual([{ ...question, id: 'L-1', at, askedAt: at }])
  await changeEntry($, scope, 'L-1', { note: 'Red is cheaper.' })
  expect(await openNow()).toEqual([{ ...question, id: 'L-1', at, askedAt: at, note: 'Red is cheaper.' }])
  await changeEntry($, scope, 'L-1', { askedAt: null })
  expect(await openNow()).toEqual([{ ...question, id: 'L-1', at, note: 'Red is cheaper.' }])
})

test('a landing closes the findings its item had before the work began, and its undo opens each again once', async () => {
  const early = '2026-01-02T01:00:00+00:00'
  // The same moment as an hour later, written with another distance from UTC.
  const begunAt = '2026-01-02T04:00:00+02:00'
  const late = '2026-01-02T03:00:00+00:00'
  const finding = (id: string, given: object = {}) => ({
    ...{ id, at: early, event: 'open', kind: 'finding', text: `Finding ${id}.`, holder: 'coordinator', class: 'minor' },
    ...given,
  })
  const change = (id: string, when: string, fields: object) => ({ id, at: when, event: 'change', ...fields })
  const engine = shopWith({
    [`${ledger}/0001.jsonl`]: linesOf(
      finding('L-1', { item: 'S1' }),
      finding('L-2'),
      finding('L-3'),
      finding('L-4', { item: 'S2' }),
      finding('L-5', { item: 'S1', kind: 'step' }),
      finding('L-6', { item: 'S2' }),
      change('L-2', early, { item: 'S1' }),
      change('L-3', late, { item: 'S1' }),
      change('L-6', late, { item: 'S1' }),
      // It names the item it has already, so it was given before the work all the same.
      change('L-1', late, { item: 'S1', holder: 'CART' }),
    ),
  })
  const { $ } = engine
  const openIds = async () => (await readOpen($, scope)).items.map(({ id }) => id)
  expect(await closeFixed($, scope, 'S1', '0a1b2c3', begunAt)).toEqual({ kind: 'written' })
  expect(await openIds()).toEqual(['L-3', 'L-4', 'L-5', 'L-6'])
  expect(linesIn(engine, `${ledger}/0001.jsonl`).at(-1)).toEqual({
    ...{ id: 'L-2', at, event: 'close', how: 'fixed', evidence: '0a1b2c3' },
  })

  expect(await reopenFixed($, scope, 'fffffff')).toEqual({ kind: 'written' })
  expect(await openIds()).toEqual(['L-3', 'L-4', 'L-5', 'L-6'])
  expect(await reopenFixed($, scope, '0a1b2c3')).toEqual({ kind: 'written' })
  expect(await reopenFixed($, scope, '0a1b2c3', 'shop')).toEqual({ kind: 'written' })
  expect((await readOpen($, scope)).items.slice(4)).toEqual([
    {
      ...{ id: 'L-7', at, kind: 'finding', holder: 'CART', class: 'minor', item: 'S1' },
      text: `${workTexts.openAgain('L-1')}Finding L-1.`,
    },
    {
      ...{ id: 'L-8', at, kind: 'finding', holder: 'coordinator', class: 'minor', item: 'S1' },
      text: `${workTexts.openAgain('L-2')}Finding L-2.`,
    },
  ])
})

test('a finding whose item was taken off is closed by no landing of it, and one that got it again by a later one alone', async () => {
  const [early, begunAt, late] = ['01', '02', '03'].map((hour) => `2026-01-02T${hour}:00:00+00:00`)
  const finding = { event: 'open', kind: 'finding', text: 'The till is slow.', holder: 'coordinator', item: 'S1' }
  const change = (id: string, when: string | undefined, item: string | null) => ({ id, at: when, event: 'change', item })
  const engine = shopWith({
    [`${ledger}/0001.jsonl`]: linesOf(
      { id: 'L-1', at: early, ...finding },
      { id: 'L-2', at: early, ...finding },
      change('L-1', early, null),
      change('L-2', early, null),
      change('L-2', late, 'S1'),
    ),
  })
  await closeFixed(engine.$, scope, 'S1', '0a1b2c3', begunAt ?? '')
  const { items } = await readOpen(engine.$, scope)
  expect(items.map(({ id, item }) => [id, item])).toEqual([
    ['L-1', undefined],
    ['L-2', 'S1'],
  ])
})
