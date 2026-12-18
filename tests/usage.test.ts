import type { EngineInterface, SessionRateLimit, SessionUsage } from 'claude-code'
import { expect, test } from 'claude-code/testing'
import { timeAt } from '../mod/core/time.ts'
import type { Scope } from '../mod/core/types.ts'
import { noteUsage } from '../mod/events/usage.ts'
import { forget } from '../mod/io/store.ts'
import { readUsage, readWeek } from '../mod/io/usage.ts'
import { makeEngine } from './engine.ts'

const resetsAt = '2030-01-01T00:00:00.000Z'
const weekAt = (percentUsed: number): SessionRateLimit => ({ kind: 'seven_day', percentUsed, resetsAt })
const fiveHours: SessionRateLimit = { kind: 'five_hour', percentUsed: 80, resetsAt }

// The reading

/** What a reply leaves behind beside the windows: checks/payloads/windows/session.measure.without-rate-limits.json. */
const replied = { promptCache: { isWarm: false, ttl: '5m', recacheTokens: 1 } } as const

/** Reads in the conversation of `engine`, or in a new one. */
const read = (given: Partial<SessionUsage>, engine = makeEngine()) => {
  const usage: SessionUsage = { startedAt: 0, context: { window: 1_000_000 }, rateLimits: [], ...given }
  return readUsage({ ...engine.$, session: { usage: () => Promise.resolve(usage) } } as unknown as EngineInterface)
}

test("the week's share and its reset are read, whatever other window stands beside it", async () => {
  const { week } = await read({ rateLimits: [fiveHours, weekAt(23.5)], ...replied })
  expect(week).toEqual({ kind: 'read', percent: 23.5, resetsAt })
  const unused = await read({ rateLimits: [{ kind: 'seven_day', percentUsed: 0 }] })
  expect(unused.week).toEqual({ kind: 'read', percent: 0, resetsAt: null })
})

test('before the first reply the week is not read yet, which says nothing of the account', async () => {
  expect((await read({ cost: { usd: 0 } })).week).toEqual({ kind: 'notReadYet' })
})

test('an account without a weekly window is told from one that is not read yet', async () => {
  expect((await read(replied)).week).toEqual({ kind: 'noWeeklyWindow' })
  expect((await read({ rateLimits: [fiveHours] })).week).toEqual({ kind: 'noWeeklyWindow' })
})

test('a week that was seen and is missing after its reset is not read yet', async () => {
  const engine = makeEngine()
  await read({ rateLimits: [weekAt(96)], ...replied }, engine)
  expect((await read(replied, engine)).week).toEqual({ kind: 'notReadYet' })
  expect((await read({ rateLimits: [fiveHours], ...replied }, engine)).week).toEqual({ kind: 'notReadYet' })
  expect((await read({ rateLimits: [weekAt(0)], ...replied }, engine)).week).toMatchObject({ kind: 'read', percent: 0 })
})

test('that a week was seen is written once', async () => {
  const { $ } = makeEngine()
  const written: unknown[] = []
  const set = (entry: { key: string }, value: never) => {
    written.push([entry.key, value])
    return $.state.set(entry as never, value)
  }
  const counted = { ...$, state: { ...$.state, set } } as unknown as EngineInterface
  for (const percent of [23, 24]) await readWeek(counted, { rateLimits: [weekAt(percent)] })
  await readWeek(counted, { rateLimits: [] })
  expect(written).toEqual([['weekSeen', true]])
})

test('the cost stands beside each of the answers, where Claude Code keeps one', async () => {
  expect((await read({ cost: { usd: 1.25 } })).costUsd).toBe(1.25)
  expect((await read({ cost: { usd: 0 }, rateLimits: [weekAt(5)] })).costUsd).toBe(0)
  expect((await read(replied)).costUsd).toBeNull()
})

// The log

const now = Date.UTC(2026, 0, 2, 3, 4, 5)
const since = timeAt(now)
const root = '/data/orchestra'
const held = `${root}/held/key.json`

/** A conversation that is named for the work `shop`, which has a session. Each test takes an id of its own. */
function logOf(conversation: string, end: string | null = null) {
  // The store keeps the open segment of a log in the module, where the test before may have left one.
  forget(`${root}/shop`)
  const session = {
    number: 1,
    name: 'shop-1',
    branch: null,
    base: null,
    conversations: [{ id: conversation, title: null, since }],
    start: since,
    end,
    account: null,
    way: 'full',
    wayReason: null,
    changedLinesAtOpen: null,
    unchecked: false,
  }
  const work = {
    format: 1,
    name: 'shop',
    kind: 'build',
    workspace: '/shop',
    remote: null,
    capabilities: { git: null, remote: null, publish: null, browser: null, gh: null, ci: null },
    pluginVersion: '1.0.0',
    createdAt: since,
    confirmed: since,
    copiedFrom: null,
    sentOn: null,
    end: null,
    sessions: [session],
  }
  const { $, files } = makeEngine({
    now,
    files: {
      [held]: JSON.stringify({ conversation, title: null, work: 'shop' }),
      [`${root}/shop/work.json`]: JSON.stringify(work),
    },
  })
  const scope: Scope = {
    place: {
      conversation,
      workspace: '/shop',
      workspaceKey: 'key',
      roots: { data: root, cache: '/cache/orchestra', passedOver: [] },
    },
    signal: new AbortController().signal,
    patience: { msLeft: 0 },
    whatBars: () => Promise.resolve(null),
  }
  const measure = async (...rateLimits: SessionRateLimit[]): Promise<void> => {
    await noteUsage($, await readWeek($, { rateLimits, ...replied }), scope)
  }
  const lines = (): unknown[] =>
    (files.get(`${root}/shop/log/0001.jsonl`) ?? '')
      .split('\n')
      .filter((line) => line !== '')
      .map((line) => JSON.parse(line) as unknown)
  return { files, measure, lines }
}

test('each change of a whole point is one line, and none less', async () => {
  const { measure, lines } = logOf('points')
  for (const percent of [23, 23, 23.4, 23.9, 24, 24.1]) await measure(weekAt(percent))
  expect(lines()).toMatchObject([
    { kind: 'usage', session: 'shop-1', conversation: 'points', percent: 23, resetsAt },
    { kind: 'usage', percent: 24, resetsAt },
  ])
  expect(lines()).toHaveLength(2)
  // The week begins again.
  await measure(weekAt(0))
  expect(lines()).toHaveLength(3)
})

test('nothing is written while there is no weekly share', async () => {
  const { measure, lines } = logOf('none')
  await measure()
  await measure(fiveHours)
  expect(lines()).toEqual([])
})

test('a share seen before the conversation holds a work is written once it does', async () => {
  const { files, measure, lines } = logOf('later')
  const mine = files.get(held) ?? ''
  files.delete(held)
  await measure(weekAt(23))
  expect(lines()).toEqual([])
  files.set(held, mine)
  await measure(weekAt(23))
  expect(lines()).toHaveLength(1)
})

test('another conversation writes the share it begins with, though it is the same', async () => {
  await logOf('first').measure(weekAt(23))
  const { measure, lines } = logOf('second')
  await measure(weekAt(23))
  expect(lines()).toHaveLength(1)
})

test('what is used after a recorded end is no line of the session that ended', async () => {
  const { measure, lines } = logOf('ended', since)
  await measure(weekAt(24))
  expect(lines()).toEqual([])
})
