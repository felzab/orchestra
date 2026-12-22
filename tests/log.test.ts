import type { EngineInterface } from 'claude-code'
import { expect, mock, test } from 'claude-code/testing'
import { keyOf } from '../mod/core/paths.ts'
import { timeAt } from '../mod/core/time.ts'
import type { Scope } from '../mod/core/types.ts'
import { takeFolder } from '../mod/io/holder.ts'
import { lineInto, logLine } from '../mod/io/log.ts'
import { answerFrom } from './caller.ts'
import { type Engine, makeEngine } from './engine.ts'

const root = '/data/orchestra'
const logPath = `${root}/shop/log/0001.jsonl`
const now = Date.UTC(2026, 0, 2, 3, 4, 5)
const start = timeAt(now - 3_600_000)

const session = (name: string, end: string | null) => ({
  number: 1,
  name,
  branch: null,
  base: null,
  conversations: [],
  start,
  end,
  way: 'full',
  wayReason: null,
  changedLinesAtOpen: null,
})
const work = (sessions: readonly object[]): string =>
  JSON.stringify({
    format: 1,
    name: 'shop',
    kind: 'build',
    workspace: '/shop',
    remote: null,
    capabilities: { git: null, remote: null, publish: null, browser: null, gh: null },
    pluginVersion: '1.0.0',
    createdAt: start,
    confirmed: start,
    sentOn: null,
    end: null,
    sessions,
  })

const scope: Scope = {
  place: {
    conversation: 'me',
    workspace: '/shop',
    workspaceKey: 'key',
    roots: { data: root, cache: '/cache/orchestra', passedOver: [] },
  },
  signal: new AbortController().signal,
  patience: { msLeft: 0 },
  whatBars: () => Promise.resolve(null),
}

/** A folder where `conversation` is named for the work 'shop', with the record of that work or none. */
function folderOf(conversation: string, record: string | null): Engine {
  return makeEngine({
    now,
    files: {
      [`${root}/held/key.json`]: JSON.stringify({ conversation, title: null, work: 'shop' }),
      ...(record === null ? {} : { [`${root}/shop/work.json`]: record }),
    },
  })
}

const linesIn = ({ files }: Engine, path = logPath): unknown[] =>
  (files.get(path) ?? '')
    .split('\n')
    .filter((line) => line !== '')
    .map((line) => JSON.parse(line) as unknown)

test('a line holds the time, its kind, the session at work, the conversation and what was given', async () => {
  const engine = folderOf('me', work([session('shop-1', start), session('shop-2', null)]))
  expect(await logLine(engine.$, scope, 'refused', { path: 'a.txt' })).toEqual({ kind: 'written' })
  expect(linesIn(engine)).toEqual([
    { at: timeAt(now), kind: 'refused', session: 'shop-2', conversation: 'me', path: 'a.txt' },
  ])
})

test('between two sessions a line bears the name of the last', async () => {
  const engine = folderOf('me', work([session('shop-1', start), session('shop-2', start)]))
  await logLine(engine.$, scope, 'wentOn', {})
  expect(linesIn(engine)).toMatchObject([{ session: 'shop-2' }])
})

test('the usage is a line of a session without an end alone', async () => {
  const between = folderOf('me', work([session('shop-1', start)]))
  expect(await logLine(between.$, scope, 'usage', { percent: 24 })).toBe(null)
  expect(between.steps).toEqual([])
  const live = folderOf('me', work([session('shop-1', start), session('shop-2', null)]))
  await logLine(live.$, scope, 'usage', { percent: 24 })
  expect(linesIn(live)).toMatchObject([{ kind: 'usage', session: 'shop-2' }])
})

test('nothing is written by a conversation that is not named, nor for a work without a record here', async () => {
  const none = async (engine: Engine, $: EngineInterface = engine.$): Promise<void> => {
    expect(await logLine($, scope, 'configured', {})).toBe(null)
    expect(engine.steps).toEqual([])
  }
  await none(folderOf('old', work([session('shop-1', null)])))
  await none(folderOf('me', null))
  await none(folderOf('me', work([session('shop-1', null)]).replace('"/shop"', '"/elsewhere"')))
  await none(makeEngine({ now }))
})

test('a line about a work that has ended goes into the log of its own folder', async () => {
  const engine = folderOf('me', work([session('shop-1', null)]))
  const into = { folder: `${root}/till`, session: 'till-2', conversation: 'me' }
  const fields = { landing: '0a1b2c3', revert: '4d5e6f7' }
  expect(await lineInto(engine.$, scope, into, 'undone', fields)).toEqual({ kind: 'written' })
  expect(linesIn(engine, `${root}/till/log/0001.jsonl`)).toEqual([
    { at: timeAt(now), kind: 'undone', session: 'till-2', conversation: 'me', ...fields },
  ])
  expect(linesIn(engine)).toEqual([])
})

test('a line that could not be logged since a file does not open is told to the caller', async () => {
  const engine = folderOf('me', '{')
  engine.state.set('heldWork', 'shop')
  expect(await logLine(engine.$, scope, 'configured', {})).toMatchObject({ kind: 'unreadable' })
  engine.files.set(`${root}/held/key.json`, '{')
  expect(await logLine(engine.$, scope, 'configured', {})).toMatchObject({ kind: 'unreadable' })
})

test('a conversation that takes the folder back writes behind a segment the other one began', async () => {
  const engine = folderOf('me', work([session('shop-1', null)]))
  const { $, files } = engine
  await logLine($, scope, 'opened', {})
  const next = `${root}/shop/log/0002.jsonl`
  files.set(next, '{"conversation":"other"}\n')
  files.set(`${root}/held/key.json`, JSON.stringify({ conversation: 'other', title: null, work: 'shop' }))

  await takeFolder($, scope, 'shop')
  await logLine($, scope, 'wentOn', {})
  expect(linesIn(engine)).toMatchObject([{ kind: 'opened' }])
  expect(linesIn(engine, next)).toMatchObject([{ conversation: 'other' }, { kind: 'wentOn', conversation: 'me' }])
})

// No timer

test('hours in which nothing happens leave the log of a live session as it is', async ($, on) => {
  const data = '/home/ada/.local/share/orchestra'
  const line = { at: start, kind: 'opened', session: 'shop-1', conversation: 'me' }
  const engine = makeEngine({
    files: {
      '/shop/a.txt': '',
      [`${data}/held/${await keyOf('/shop')}.json`]: JSON.stringify({ conversation: 'me', title: null, work: 'shop' }),
      [`${data}/shop/work.json`]: work([session('shop-1', null)]),
      [`${data}/shop/log/0001.jsonl`]: `${JSON.stringify(line)}\n`,
    },
  })
  answerFrom(engine, on, 'me')
  mock.env(on, { HOME: '/home/ada' })
  const clock = mock.clock(on, { now })

  await $.session.start({ cwd: '/shop', surface: null, isInteractive: true })
  // The tools are offered from the start where the mod has found the live session, so it would log here.
  const provider = { plugin: 'orchestra@inline', tier: 'user' } as const
  expect((await $.tool.offer({ tool: 'mcp__orchestra__status', provider, for: 'list' })).isOffered).toBe(true)

  await $.command.run({
    command: 'orchestra:start',
    args: '',
    origin: { kind: 'composer' },
    presentation: { isFullscreen: false, columns: 80 },
  })
  await $.turn.start({ text: '', turnId: 'one' })

  const before = [...engine.files]
  await clock.advance(3 * 3_600_000)
  expect([...engine.files]).toEqual(before)
})
