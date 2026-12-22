import type { EngineInterface } from 'claude-code'
import { expect, test } from 'claude-code/testing'
import { timeAt } from '../mod/core/time.ts'
import type { Scope } from '../mod/core/types.ts'
import { logLine } from '../mod/io/log.ts'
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

const linesIn = ({ files }: Engine): unknown[] =>
  (files.get(logPath) ?? '')
    .split('\n')
    .filter((line) => line !== '')
    .map((line) => JSON.parse(line) as unknown)

test('a line holds the time, its kind, the conversation, what was given, and the session at work or else the last', async () => {
  const live = [session('shop-1', start), session('shop-2', null), session('shop-3', start)]
  const between = [session('shop-1', start), session('shop-2', start)]
  for (const [kind, sessions] of [
    ['wentOn', live],
    ['wentOn', between],
    ['usage', live],
  ] as const) {
    const engine = folderOf('me', work(sessions))
    expect(await logLine(engine.$, scope, kind, { percent: 24 })).toEqual({ kind: 'written' })
    expect(linesIn(engine)).toEqual([{ at: timeAt(now), kind, session: 'shop-2', conversation: 'me', percent: 24 }])
  }
  // What is used between two sessions was not used by the last.
  const none = folderOf('me', work(between))
  expect(await logLine(none.$, scope, 'usage', { percent: 24 })).toBe(null)
  expect(none.steps).toEqual([])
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

test('a line that could not be logged since a file does not open is told to the caller', async () => {
  const engine = folderOf('me', '{')
  engine.state.set('heldWork', 'shop')
  expect(await logLine(engine.$, scope, 'configured', {})).toMatchObject({ kind: 'unreadable' })
  engine.files.set(`${root}/held/key.json`, '{')
  expect(await logLine(engine.$, scope, 'configured', {})).toMatchObject({ kind: 'unreadable' })
})
