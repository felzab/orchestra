// The person's stop for the week: when it holds new agents, what is said of it, and what goes on after the reset. The
// ledger's part of a hold stands in tests/holds.test.ts, and the yes to usage credits in tests/extra-usage.test.ts.
import type { EngineInterface, SessionUsage } from 'claude-code'
import { expect, mock, test } from 'claude-code/testing'
import { renderOrder } from '../mod/core/order.ts'
import { briefFile, keyOf } from '../mod/core/paths.ts'
import type { Helper, LogLine, PlannedItem, PlannedSession, Session, Work } from '../mod/core/records.ts'
import { timeAt } from '../mod/core/time.ts'
import type { Call, EndFacts, JsonObject } from '../mod/core/types.ts'
import { isHeld, type WeekFacts } from '../mod/core/week-stop.ts'
import { makeScope } from '../mod/events/session.ts'
import { noteTurnEnd } from '../mod/events/turn-end.ts'
import { takePrompt } from '../mod/events/turn.ts'
import { stopBuilding, weekLine } from '../mod/events/week-stop.ts'
import { findLiveSession } from '../mod/io/holder.ts'
import { holdsWorkBack, readStand } from '../mod/io/week-held.ts'
import { answerCall } from '../mod/ops/do.ts'
import { endParts } from '../mod/ops/end-parts.ts'
import { makeRegistry } from '../mod/ops/registry.ts'
import { startParts } from '../mod/ops/start-parts.ts'
import { awayTexts } from '../mod/text/away.ts'
import { dueTexts } from '../mod/text/due.ts'
import { endWeekStopStep } from '../mod/text/end-week-stop.ts'
import { weekStopTexts } from '../mod/text/week-stop.ts'
import { answerFrom, callOf, data, faultsIn, held, inProject, makeCaller, me, recorded, run, worked } from './caller.ts'
import { loadLimit } from './engine.ts'

const now = Date.UTC(2026, 0, 2, 3, 4, 45)
const hour = 60 * 60_000
/** The reset so many hours from now, as Claude Code gives it. */
const inHours = (hours: number): string => new Date(now + hours * hour).toISOString()
/** The day and the time of that reset as a person reads it, by another way than the program's. */
const said = (hours: number, between = ' at '): string => {
  const at = new Date(Math.round((now + hours * hour) / 60_000) * 60_000)
  const [day, time] = [{ weekday: 'long' }, { hour: '2-digit', minute: '2-digit', hour12: false }].map((form) =>
    at.toLocaleString('en-GB', form as Intl.DateTimeFormatOptions),
  )
  return `${day ?? ''}${between}${time ?? ''}`
}

const shop = `${data}/shop`
const settingsFile = `${data}/my-settings.json`
const item = (id: string, given: Partial<PlannedItem> = {}): PlannedItem => ({
  ...{ id, title: id, paths: [`src/${id}.ts`], requirements: [], premises: [] },
  ...given,
})
const helper = (name: string, given: Partial<Helper> = {}): Helper => ({
  ...{ name, session: 'shop-1', state: 'running', report: null, type: 'orchestra:writer', job: 'build', rounds: 1 },
  ...{ item: name.split('-')[0] ?? '', agentId: `a-${name}` },
  ...given,
})
/** A model that no longer has the call must neither guess nor write a second order, which would leave the entry open. */
const heldText = (agent: string): string =>
  `Dispatch ${agent}: make the Agent call that brief gave for it again. Where you no longer have it, call Agent with that name and the type \`orchestra:writer\` all the same, and orchestra says what each field has to be; write no second order for it.`
const waits = (id: string, agent: string, trigger: string, text?: string): JsonObject => ({
  ...{ id, at: timeAt(now), event: 'open', kind: 'dispatch', holder: 'coordinator', trigger, agent },
  text: text ?? heldText(agent),
})
/** The two lines of an earlier session in which each of 300 agents took so many points. */
const measured = (rate: number): readonly LogLine[] =>
  (['start', 'end'] as const).map((when) => ({
    ...{ at: timeAt(now - hour), kind: 'usage', session: `before-${String(rate)}`, conversation: me, when, stop: 80 },
    ...{ resetsAt: 'then', percent: when === 'start' ? 10 : 10 + 300 * rate, agents: when === 'start' ? 0 : 300 },
  }))
const linesOf = (lines: readonly object[]): string => lines.map((line) => `${JSON.stringify(line)}\n`).join('')

interface Given {
  /** `none` is an account without a weekly window, and `unread` the time before the first reply. */
  readonly week?: number | 'none' | 'unread'
  /** `null` for a window that names no reset. */
  readonly resetsAt?: string | null
  readonly settings?: JsonObject
  readonly session?: Partial<Session>
  readonly work?: Partial<Work>
  readonly items?: readonly PlannedItem[]
  readonly helpers?: readonly Helper[]
  readonly entries?: readonly JsonObject[]
  readonly log?: readonly LogLine[]
  readonly files?: Readonly<Record<string, string>>
}

/** The work `shop`, held by this conversation in a project with git, at the level quick, with a stop of 95. */
function folderOf(given: Given = {}) {
  const { settings = {}, items = [], helpers = [], entries = [], log = [], session = {} } = given
  const work = {
    ...recorded,
    ...given.work,
    sessions: recorded.sessions.map((one) => ({ ...one, way: 'quick', ...session })),
  }
  const engine = inProject(
    makeCaller({
      now,
      files: {
        [held]: JSON.stringify({ conversation: me, title: null, work: 'shop' }),
        [`${shop}/work.json`]: JSON.stringify(work),
        [`${shop}/plan.json`]: JSON.stringify({ format: 1, sessions: [], items }),
        ...(log.length === 0 ? {} : { [`${shop}/log/0001.jsonl`]: linesOf(log) }),
        ...(entries.length === 0 ? {} : { [`${shop}/ledger/0001.jsonl`]: linesOf(entries) }),
        [settingsFile]: JSON.stringify({ usageStopPercent: 95, ...settings }),
        ...Object.fromEntries(
          helpers.flatMap((one) => [
            [`${shop}/agents/${one.name}.json`, JSON.stringify(one)],
            [
              `${data}/started/a-${one.name}.json`,
              JSON.stringify({
                ...{ agentId: `a-${one.name}`, workspace: '/shop', work: 'shop', name: one.name, conversation: me },
                ...{ type: 'orchestra:writer', session: 'shop-1', dispatchedAt: timeAt(now) },
              }),
            ],
          ]),
        ),
        ...given.files,
      },
    }),
  )
  engine.state.set('heldWork', 'shop')
  /** What Claude Code says, which a test changes as the session goes on. */
  const claude = { week: given.week ?? 96, resetsAt: given.resetsAt === undefined ? inHours(23) : given.resetsAt, id: me, runs: true }
  const submitted: string[] = []
  const pushed: string[] = []
  const appended: string[] = []
  const $ = {
    ...engine.$,
    agent: {
      list: () =>
        Promise.resolve(
          helpers.filter(({ state }) => claude.runs && state === 'running').map(({ name }) => ({ id: `a-${name}`, status: 'running' })),
        ),
    },
    session: {
      ...engine.$.session,
      id: () => Promise.resolve(claude.id),
      turns: () => Promise.resolve(1),
      surfaces: () => Promise.resolve([]),
      append: ({ message }: { message: { content: readonly { text: string }[] } }) => (
        appended.push(...message.content.map(({ text }) => text)), Promise.resolve({ message, uuid: 'one' })
      ),
      usage: () => {
        const { week, resetsAt } = claude
        const window = { kind: 'seven_day', percentUsed: week, ...(resetsAt === null ? {} : { resetsAt }) }
        return Promise.resolve({
          context: {},
          rateLimits: typeof week === 'number' ? [window] : [],
          ...(week === 'unread' ? {} : { promptCache: {} }),
        })
      },
    },
    prompt: { submit: ({ text }: { text: string }) => (submitted.push(text), Promise.resolve({ text })) },
    tool: {
      ...engine.$.tool,
      call: ({ message }: { message: string }) => (pushed.push(message), Promise.resolve({ result: null })),
    },
  } as unknown as EngineInterface
  const folder = { ...engine, $, claude, submitted, pushed, appended }
  return {
    ...folder,
    /** Changes a JSON file of the folder. */
    change: (path: string, fields: JsonObject) =>
      folder.files.set(path, JSON.stringify({ ...(JSON.parse(folder.files.get(path) ?? '{}') as object), ...fields })),
    /** The first of the registry's holds that keeps this agent back, asked in their order as the dispatch does. */
    ask: async (agent = 'S9-BUILD') => {
      const scope = await makeScope($, run)
      for (const hold of makeRegistry($).dispatchHolds) {
        const answer = await hold.ask(scope, agent)
        if (answer !== null) return answer
      }
      return null
    },
    /** What the text on the week is after a turn that ended so. */
    turn: async (isAnswered = true) => {
      const scope = await makeScope($, run)
      const live = await findLiveSession($, scope)
      return live === null ? null : weekLine($, scope, live, isAnswered)
    },
    /** What the conversation is told in the middle of its turn, once the week's share has moved to this. */
    moves: async (week: number) => {
      claude.week = week
      appended.length = 0
      await stopBuilding($, await makeScope($, run))
      return [...appended]
    },
    holdsBack: async () => holdsWorkBack($, await makeScope($, run)),
    /** Moves the clock, and lets what a timer began come to its end. */
    pass: async (hours: number) => {
      await engine.$.clock.sleep(hours * hour)
      // What it does waits for a digest too, which no number of settled promises lets through.
      for (let round = 0; round < 20; round += 1) {
        await keyOf('/shop')
        for (let turns = 0; turns < 200; turns += 1) await Promise.resolve()
      }
    },
  }
}

const orderOf = (name: string, job: 'build' | 'read-plan' | 'proof', of: PlannedItem) =>
  renderOrder(
    {
      ...{ name, job, item: of, base: null, root: '/plugin' },
      ...{ isPlanSession: false, goalAdditions: null, places: [], requirements: [], workFolder: shop },
      ...{ treeSetup: { value: null, source: 'default' }, earlier: null, checklists: [], notes: null },
    },
    [],
  )

const ended = { answer: 'done', durationMs: 1, isAborted: false, turnId: 'one', reason: 'answer' } as const

/** The person writes a message. */
const write = ({ $ }: { readonly $: EngineInterface }) =>
  takePrompt($, { text: 'go on', wait: false, origin: { kind: 'composer' } }, run)

// The hold

test('what is left goes out above the stop where it ends at most 2 points above it and at most at 100', () => {
  const facts: WeekFacts = {
    ...{ share: 98, stop: 98, running: 0, toCome: 1, rate: 0.32 },
    ...{ mayUseCredits: false, continueAfterReset: false, waitsForPerson: null },
  }
  const cases: readonly (readonly [Partial<WeekFacts>, boolean])[] = [
    [{ share: 97.9, toCome: null }, false],
    [{ running: 2, toCome: 2 }, false],
    [{ share: 99, running: 1, toCome: 1 }, false],
    [{ running: 7, toCome: 12 }, true],
    [{ share: 99, running: 2, toCome: 1 }, true],
    [{ share: 99.5, stop: 99 }, true],
    [{ share: 95, stop: 95, running: 2, toCome: 2 }, false],
    [{ share: 95, stop: 95, running: 3, toCome: 2 }, true],
    [{ toCome: null }, true],
    [{ rate: null }, true],
    // Somebody wants to start one, so one is to come also where the plan names none.
    [{ share: 99.5, toCome: 0 }, true],
    [{ share: 99.9, stop: 100, running: 9 }, false],
    [{ share: 100, stop: 100, rate: 0 }, true],
    [{ share: 100, stop: 100, mayUseCredits: true }, false],
    // Once the week has begun anew.
    [{ share: 3, waitsForPerson: 98 }, true],
    [{ share: 3, waitsForPerson: 98, continueAfterReset: true }, false],
    [{ share: 96, stop: 100, waitsForPerson: 96 }, false],
  ]
  for (const [given, answer] of cases) expect([given, isHeld({ ...facts, ...given })]).toEqual([given, answer])
})

test('a dispatch is held from the stop in force on, by the figure Claude Code gives the session and nothing else', async () => {
  const ruling = {
    ...{ number: 1, at: timeAt(now), session: 'shop-1', question: null, options: [], recommended: null, note: null },
    ...{ answer: 'to the limit', source: 'chat', reach: 'session', withdraws: null, replaces: null },
    sets: { usageStopPercent: 100 },
  }
  const toTheLimit = { files: { [`${shop}/rulings.jsonl`]: linesOf([ruling]) } }
  const cases: readonly (readonly [Given, string | null])[] = [
    [{ week: 94.9 }, null],
    [{ week: 95 }, 'reset'],
    // Nobody can say which plan the account has, so 80 holds.
    [{ week: 79, settings: { usageStopPercent: null } }, null],
    [{ week: 80, settings: { usageStopPercent: null } }, 'reset'],
    [{ week: 99.9, ...toTheLimit }, null],
    [{ week: 100, ...toTheLimit }, 'reset'],
    [{ week: 100, ...toTheLimit, session: { mayUseCredits: true } }, null],
    [{ week: 'unread' }, null],
    [{ week: 'none' }, null],
    // The person's stop is asked first and answers alone.
    [{ week: 96, session: { stoppedAt: timeAt(now) } }, 'go-on'],
  ]
  for (const [given, trigger] of cases) {
    const folder = folderOf(given)
    expect([given, (await folder.ask())?.trigger ?? null, faultsIn(folder)]).toEqual([given, trigger, []])
  }
  const [first] = [await folderOf({ week: 95.5 }).ask()]
  expect(first?.sentence).toContain("95.5 % of the week is used and the person's stop is 95 %, so S9-BUILD waits")
  expect(first?.sentence).toContain(`lets new agents start again; it begins anew on ${said(23)}.`)
  // Nothing can go on past the limit itself.
  expect(await folderOf({ week: 100, items: [item('S1')] }).turn()).not.toContain('run to the limit')
})

test('at each dispatch the agents that run, those to come and the dearest rate decide, and one the plan does not hold is one more', async () => {
  const three = [item('S1'), item('S2'), item('S3')]
  const orders = Object.fromEntries(
    await Promise.all(
      three.map(async (one) => [briefFile(shop, `${one.id}-BUILD`), await orderOf(`${one.id}-BUILD`, 'build', one)]),
    ),
  ) as Record<string, string>
  // The last session was the cheaper one.
  const base: Given = {
    ...{ week: 99, settings: { usageStopPercent: 98 }, items: three, files: orders },
    log: [...measured(0.32), ...measured(0.17)],
  }
  const done = helper('S1-BUILD', { state: 'reported', report: 'a.md' })
  const [one, two] = [helper('S1-BUILD'), helper('S2-BUILD')]
  const last: Given = { week: 95, settings: { usageStopPercent: 95 }, items: [item('S2')], helpers: [two] }
  const cases: readonly (readonly [string, Given, string, boolean])[] = [
    ['two run and one is to come', { helpers: [one, two] }, 'S3-BUILD', true],
    ['the same, let through and not listed yet', { helpers: [one, { ...two, state: 'dispatched' }] }, 'S3-BUILD', true],
    ['one runs and one is to come', { helpers: [done, two] }, 'S3-BUILD', false],
    // As at its spawn, once the dispatch has written its record.
    ['the same one, under way', { helpers: [done, two, helper('S3-BUILD', { state: 'dispatched' })] }, 'S3-BUILD', false],
    ['one the plan does not hold', { helpers: [done, two] }, 'S9-BUILD', true],
    ['a message to one whose report is in', { helpers: [done, two] }, 'S1-BUILD', true],
    ['no item', { items: [], log: measured(0.01) }, 'S3-BUILD', true],
    ['no rate', { helpers: [done, two], log: [] }, 'S3-BUILD', true],
    ['a plan that cannot be read', { files: { ...orders, [`${shop}/plan.json`]: '{' }, log: measured(0.01) }, 'S3-BUILD', true],
    ['a log that cannot be read', { files: { ...orders, [`${shop}/log/0002.jsonl`]: '{' }, log: measured(0.01) }, 'S3-BUILD', true],
    ['a record that cannot be read', { files: { ...orders, [`${shop}/agents/S4-BUILD.json`]: '{' }, log: measured(0.01) }, 'S3-BUILD', true],
    // Ten agents took 9 points in one session and 3 in another: three more bring the week to 97.7 or to 95.9.
    ['after a dear session and a cheap one', { ...last, log: [...measured(0.9), ...measured(0.3)] }, 'S9-BUILD', true],
    ['after the cheap one alone', { ...last, log: measured(0.3) }, 'S9-BUILD', false],
  ]
  for (const [what, given, agent, isBack] of cases) {
    expect([what, (await folderOf({ ...base, ...given }).ask(agent)) !== null]).toEqual([what, isBack])
  }
})

test('a start that was held counts for everybody who asks, so none is named that would be held again', async () => {
  const three = [item('S1'), item('S2'), item('S3')]
  const named = ['S3-BUILD', 'S3-BUILD-2'] as const
  const files = Object.fromEntries(
    await Promise.all(named.map(async (name) => [briefFile(shop, name), await orderOf(name, 'build', item('S3'))])),
  ) as Record<string, string>
  // The report of S1-BUILD is in, S2-BUILD runs, and S3 is to come.
  const done = helper('S1-BUILD', { state: 'reported', report: 'a.md' })
  const base = { settings: { usageStopPercent: 98 }, items: three, files, log: measured(0.32), helpers: [done, helper('S2-BUILD')] }
  const message = { ...waits('L-1', 'S1-BUILD', 'reset'), kind: 'message' }
  const nameless = { ...waits('L-1', '', 'reset'), agent: undefined } as unknown as JsonObject
  const cases: readonly (readonly [string, number, readonly JsonObject[], readonly string[], boolean])[] = [
    ['a message to one whose report is in', 99, [message], ['S1-BUILD', 'S3-BUILD'], true],
    ['the same, where it fits', 98, [message], ['S1-BUILD', 'S3-BUILD'], false],
    ["the same since the person's stop", 99, [{ ...message, trigger: 'go-on' }], ['S1-BUILD', 'S3-BUILD'], true],
    ['the one the plan counts', 99, [waits('L-1', 'S3-BUILD', 'reset')], ['S3-BUILD'], false],
    ['two for one place', 99, [waits('L-1', 'S3-BUILD', 'reset'), waits('L-2', 'S3-BUILD-2', 'reset')], [...named], true],
    ['a dispatch and a message to one agent', 98, [message, waits('L-2', 'S1-BUILD', 'reset')], ['S1-BUILD'], false],
    ['one without a name', 99, [nameless], ['', 'S3-BUILD'], true],
  ]
  for (const [what, week, entries, agents, isBack] of cases) {
    const folder = folderOf({ ...base, week, entries })
    for (const agent of agents) expect([what, agent, (await folder.ask(agent)) !== null]).toEqual([what, agent, isBack])
    expect([what, await folder.holdsBack()]).toEqual([what, isBack])
    await noteTurnEnd(folder.$, ended, run)
    expect([what, folder.submitted.some((text) => text.includes('L-1 waits no longer'))]).toEqual([what, !isBack])
  }
})

test('what still goes out above the stop counts those who read the whole work last, each once', async () => {
  // All of the last session is built. Whoever runs the earlier session's proof and two readers are left, since orchestra chose
  // the lower level of this session itself.
  const sessions = [
    { ...recorded.sessions[0], name: 'shop-0', way: 'thorough', end: timeAt(now - hour) },
    { ...recorded.sessions[0], number: 2, name: 'shop-1', way: 'quick' },
  ]
  const requirement = { id: 'REQ-1', statement: 'It adds.', source: 'sentence 1', proof: 'pnpm test', kind: 'test', session: 'shop-0' }
  const [part, last] = [item('S1', { landed: '0a1b2c3' }), item('S2', { paths: [], stage: 'final' })]
  const stage = { stage: 'final', number: 1, item: 'S2', commit: '0a1b2c3', base: null, tree: null, readers: ['S2-REVIEW-INTENT', 'S2-REVIEW-INTENT-2'] }
  const helpers = [helper('S1-BUILD', { state: 'reported', report: 'a.md' })]
  const orders = Object.fromEntries(
    await Promise.all([part, last].map(async (on) => [briefFile(shop, `${on.id}-PROOF`), await orderOf(`${on.id}-PROOF`, 'proof', on)])),
  ) as Record<string, string>
  const ruling = { number: 1, at: timeAt(now), session: 'shop-1', question: null, options: [], answer: 'Check it less.', source: 'chat' }
  const isLess = 'the person asked for less in this session alone'
  for (const [what, isOrdered, held, count] of [
    ['before anybody asked for the reading', false, null, 3],
    // One counts as to come wherever somebody wants to start one.
    [isLess, false, null, 1],
    ['its orders are written', true, null, 3],
    ['the run of the proof is held', true, 'S2-PROOF', 3],
    ['a run on a part is held', true, 'S1-PROOF', 4],
  ] as const) {
    const own = sessions.map((one) => (one.name === 'shop-1' && isOrdered ? { ...one, stages: [stage] } : one))
    const folder = folderOf({
      ...{ week: 95, helpers, log: measured(0.1), entries: held === null ? [] : [waits('L-1', held, 'reset')] },
      files: {
        ...orders,
        ...(what === isLess ? { [`${shop}/rulings.jsonl`]: linesOf([{ ...ruling, reach: 'session', sets: { thoroughness: 'simple' } }]) } : {}),
        [`${shop}/work.json`]: JSON.stringify({ ...recorded, sessions: own }),
        [`${shop}/plan.json`]: JSON.stringify({ format: 1, sessions: [], items: isOrdered ? [part, last] : [part], requirements: [requirement] }),
      },
    })
    // Each counts twice, at a tenth of a point.
    expect([what, (await readStand(folder.$, await makeScope(folder.$, run)))?.end?.toFixed(1)]).toEqual([what, (95 + 0.2 * count).toFixed(1)])
  }
})

test('the reader of what a session leaves for the next passes the stop below 100, and no other reader of a plan does', async () => {
  const files = {
    [briefFile(shop, 'shop-1-READ-PLAN')]: await orderOf('shop-1-READ-PLAN', 'read-plan', item('shop-1', { paths: [] })),
    [briefFile(shop, 'S2-READ-PLAN')]: await orderOf('S2-READ-PLAN', 'read-plan', item('S2')),
  }
  const cases = [
    [{ week: 99 }, 'shop-1-READ-PLAN', null],
    [{ week: 99 }, 'S2-READ-PLAN', 'reset'],
    [{ week: 100 }, 'shop-1-READ-PLAN', 'reset'],
    [{ week: 99, session: { stoppedAt: timeAt(now) } }, 'shop-1-READ-PLAN', 'go-on'],
  ] as const
  for (const [given, agent, trigger] of cases) {
    const answer = await folderOf({ ...given, files }).ask(agent)
    expect([given, agent, answer?.trigger ?? null]).toEqual([given, agent, trigger])
  }
})

// Once the week has begun anew

test('what the week held waits below the stop until the person writes, and what it never held waits for nobody', async () => {
  const folder = folderOf()
  expect((await folder.ask())?.trigger).toBe('reset')
  // Between the reset and the next reply Claude Code gives no window at all.
  for (const week of ['none', 3] as const) {
    folder.claude.week = week
    const answer = await folder.ask()
    expect([week, answer?.trigger, answer?.sentence]).toEqual([
      week,
      'reset',
      'The week has begun anew, and new agents go out once the person has written a message, so S9-BUILD waits in the ledger; orchestra names it then.',
    ])
  }
  await write(folder)
  // It counts for every later turn, whoever begins it.
  for (const time of [1, 2]) expect([time, await folder.ask()]).toEqual([time, null])

  // A stop they raise ends the wait too, without another message.
  const raised = folderOf()
  await write(raised)
  expect((await raised.ask())?.trigger).toBe('reset')
  raised.change(settingsFile, { usageStopPercent: 100 })
  expect(await raised.ask()).toBeNull()

  const on = folderOf({ settings: { continueAfterReset: true } })
  await on.ask()
  on.claude.week = 3
  expect(await on.ask()).toBeNull()

  // Seen by the turn's end alone, also of a turn the person broke off, with nobody trying to start one.
  const seen = folderOf()
  await seen.turn(false)
  seen.claude.week = 3
  expect((await seen.ask())?.trigger).toBe('reset')

  // It was going on above the stop as the week began anew.
  const fits = folderOf({ week: 98, settings: { usageStopPercent: 98 }, items: [item('S1')], log: measured(0.32) })
  fits.state.set('waitsForPerson', 98)
  await fits.turn()
  fits.claude.week = 3
  expect(await fits.ask()).toBeNull()
})

test('one that was held is named once the week lets it start, by the figure and not by the time of the reset', async () => {
  const entries = [waits('L-1', 'S9-BUILD', 'reset')]
  // In a second conversation, three days before the reset it waited for.
  const other = folderOf({ week: 12, resetsAt: inHours(72), entries })
  await noteTurnEnd(other.$, ended, run)
  expect(other.submitted).toEqual([expect.stringContaining('L-1 waits no longer')])

  // Five agents ran as it was held, and have ended since. Nobody has written.
  const five = ['S1', 'S2', 'S3', 'S4', 'S5'].map((id) => helper(`${id}-BUILD`))
  const plan = [...five.map((one) => item(one.item ?? '')), item('S9')]
  const base: Given = { week: 98, settings: { usageStopPercent: 98 }, items: plan, log: measured(0.32), entries }
  const files = { [briefFile(shop, 'S9-BUILD')]: await orderOf('S9-BUILD', 'build', item('S9')) }
  const before = folderOf({ ...base, files, helpers: five })
  expect(await before.ask()).not.toBeNull()
  const reported = five.map((one): Helper => ({ ...one, state: 'reported', report: 'a.md' }))
  const after = folderOf({ ...base, files, helpers: reported })
  after.state.set('waitsForPerson', before.state.get('waitsForPerson'))
  await noteTurnEnd(after.$, ended, run)
  expect(after.submitted).toEqual([expect.stringContaining('L-1 waits no longer')])
  expect(await after.ask()).toBeNull()
})

// What is said of the stop

const passOn = (message: string): string => `Tell the person, in these words: "${message}"`
const stopped =
  '96 % of your weekly limit is used, and orchestra stops at 95 %. So no new agent starts, and the rest of the work waits.'

test('the message on the stop says what happens at the reset, once for each reset, and only where something is left to start', async () => {
  const ready = { items: [item('S1')] }
  const goOn = 'To go on now all the same, say "run to the limit".'
  const start = 'Once the week has begun anew'
  const closed = ' If this conversation is closed by then, type `/orchestra:start` in a new one.'
  const off = `${start}, on ${said(23)}, write me a message here and I go on, or say now that I should go on by myself then, for which this computer has to stay on and this conversation open.${closed}`
  const on = { settings: { continueAfterReset: true } }
  const cases: readonly (readonly [string, Given, string | null])[] = [
    ['off, in 23 hours', ready, off],
    [
      'on, in 23 hours',
      { ...ready, ...on },
      `I go on by myself once the week has begun anew, on ${said(23)}, if this computer is on and this conversation still open then. If not, write me a message here, or type \`/orchestra:start\` in a new conversation. Say "wait for me" if you do not want that.`,
    ],
    ['on, in 25 hours', { ...ready, ...on, resetsAt: inHours(25) }, `${start}, on ${said(25)}, write me a message here and I go on. That is more than a day away, so I do not go on by myself.${closed}`],
    ['off, in 25 hours', { ...ready, resetsAt: inHours(25) }, `${start}, on ${said(25)}, write me a message here and I go on.${closed}`],
    ['no time', { ...ready, ...on, resetsAt: null }, `${start}, write me a message here and I go on.${closed}`],
    ['a held start', { entries: [waits('L-1', 'S9-BUILD', 'reset')] }, off],
    ['nothing left', { items: [item('S1', { landed: '0a1b2c3' })] }, null],
    // Nothing of a document that was accepted is left to land, and no agent goes out for it any more.
    [
      'an accepted document',
      {
        ...ready,
        helpers: [helper('S1-BUILD', { state: 'reported', report: 'a.md' })],
        log: [{ at: timeAt(now), kind: 'judged', session: 'shop-1', conversation: me, agent: 'S1-BUILD', round: 1, verdict: 'accepted', reason: null }],
      },
      null,
    ],
    ['an agent runs', { items: [item('S1'), item('S2')], helpers: [helper('S2-BUILD')] }, null],
    [
      "the person's stop",
      { entries: [waits('L-1', 'S9-BUILD', 'reset')], session: { stoppedAt: timeAt(now) } },
      null,
    ],
    ['below the stop', { ...ready, week: 94 }, null],
  ]
  for (const [what, given, follows] of cases) {
    const folder = folderOf(given)
    expect([what, await folder.turn(false)]).toEqual([what, null])
    expect([what, await folder.turn()]).toEqual([what, follows === null ? null : passOn(`${stopped} ${goOn} ${follows}`)])
    expect([what, await folder.turn(), folder.asked, faultsIn(folder)]).toEqual([what, null, [], []])
    if (what !== 'off, in 23 hours') continue
    // The next week's stop is another one.
    folder.claude.resetsAt = inHours(23 + 168)
    expect(await folder.turn()).toContain(stopped)
    // So is one the person raised.
    folder.change(settingsFile, { usageStopPercent: 96 })
    expect(await folder.turn()).toContain('orchestra stops at 96 %')
    expect(await folder.turn()).toBeNull()
  }
})

test('a start refused at the stop leaves the news to the message at the end of that turn, and names a way on only where that came before', async () => {
  const folder = folderOf({ items: [item('S1')] })
  const begun = `96 % of the week is used and the person's stop is 95 %, so S9-BUILD waits in the ledger; orchestra names it once the week lets new agents start again; it begins anew on ${said(23)}. `
  const leaves =
    'Do not tell the person of this in your reply, nor name them a way on: as this turn ends, orchestra gives you the message for them, which says both. ' +
    'While another agent still runs, let it finish and land its work: the message then comes once none runs, and until then you say only that S9-BUILD waits. ' +
    'Where you gave them that message before, it does not come again: say in this reply that the week still holds new agents, and until when'
  const refused = `${begun}${leaves}, and that "run to the limit" lets them start now all the same.`
  expect([(await folder.ask())?.sentence, await folder.turn()]).toEqual([refused, expect.stringContaining(`${stopped} To go on now all the same, say "run to the limit".`)])
  expect([(await folder.ask())?.sentence, await folder.turn()]).toEqual([refused, null])
  // Nothing can go on past the limit itself.
  expect((await folderOf({ week: 100 }).ask())?.sentence).toEndWith('and until when.')
})

test('where the week begins anew before the message on the stop came, the person hears once that the work waits for them', async () => {
  const waiting = 'The week has begun anew, and what is left waits for you: write a message and I go on.'
  const given = { items: [item('S1'), item('S2')], helpers: [helper('S2-BUILD')] }
  const away = { since: timeAt(now) }
  const folder = folderOf({ ...given, work: { away } })
  expect(await folder.turn()).toBeNull()
  folder.claude.week = 'none'
  expect(await folder.turn()).toBeNull()
  folder.claude.runs = false
  expect([await folder.turn(false), await folder.turn(), folder.pushed]).toEqual([null, passOn(waiting), [waiting]])
  folder.claude.week = 3
  expect(await folder.turn()).toBeNull()

  // The message on the stop has said it already.
  const told = folderOf(given)
  told.claude.runs = false
  expect(await told.turn()).toContain(stopped)
  told.claude.week = 3
  expect(await told.turn()).toBeNull()
  // That of an earlier week says nothing of this one.
  for (const week of [1, 2]) {
    await write(told)
    Object.assign(told.claude, { week: 96, resetsAt: inHours(23 + week * 168), runs: true })
    expect([week, await told.turn()]).toEqual([week, null])
    Object.assign(told.claude, { week: 3, resetsAt: inHours(23 + (week + 1) * 168), runs: false })
    expect([week, await told.turn()]).toEqual([week, passOn(waiting)])
  }
})

test('a session that goes on above the stop says so once, and where it takes more after all the message opens with that', async () => {
  const folder = folderOf({ week: 98, settings: { usageStopPercent: 98 }, items: [item('S1')], log: measured(0.32) })
  expect(await folder.turn()).toBe(
    passOn(
      '98 % of your weekly limit is used, and your stop is 98 %. If nothing else uses Claude meanwhile, the rest ' +
        'should bring the week to 99 % at the most, so I finish it.',
    ),
  )
  expect(await folder.turn()).toBeNull()
  folder.change(`${shop}/plan.json`, { items: [item('S1'), item('S2'), item('S3'), item('S4')] as unknown as JsonObject[] })
  const message = await folder.turn()
  expect(message).toContain('"The week has filled up faster than I reckoned. 98 % of your')
  expect(await folder.turn()).toBeNull()
  // Where something is due as well, one prompt says both, and once who wrote it.
  const both = folderOf({ week: 98, settings: { usageStopPercent: 98 }, items: [item('S1')], log: measured(0.32) })
  await noteTurnEnd(both.$, ended, run)
  const [prompt = ''] = both.submitted
  expect(prompt).toStartWith('Orchestra wrote this for Claude, not the person, who need do nothing. Tell the person')
  expect(prompt).toContain('\nDue now: S1 can begin')
  expect(prompt.match(/Orchestra wrote/g)).toHaveLength(1)
  // By the person's yes to usage credits it goes on without a reckoning, so nothing is promised.
  const paid = { week: 100, settings: { usageStopPercent: 100 }, session: { mayUseCredits: true } }
  expect(await folderOf({ ...paid, items: [item('S1')], log: measured(0.32) }).turn()).toBeNull()
})

test('a person who is away is told once that the week holds the work back', async () => {
  const away = { since: timeAt(now) }
  const folder = folderOf({ items: [item('S1')], work: { away } })
  // At the second end nothing is left to say, and the week is why nothing runs.
  for (const time of [1, 2]) {
    await noteTurnEnd(folder.$, ended, run)
    expect([time, folder.submitted.length, folder.pushed]).toEqual([
      time,
      1,
      // The whole message would be cut off on a phone before what they can do.
      ['Nothing new starts in "shop": your weekly stop of 95 % is reached. Open the conversation to say how it goes on.'],
    ])
  }
  // Where it goes on by itself nobody has to open anything.
  const byItself = folderOf({ items: [item('S1')], work: { away }, settings: { continueAfterReset: true } })
  await noteTurnEnd(byItself.$, ended, run)
  expect(byItself.pushed).toEqual([
    `Nothing new starts in "shop": your weekly stop of 95 % is reached. It goes on by itself on ${said(23)}, if this computer is on and the conversation open.`,
  ])
  // That the session goes on is no reason to call anybody.
  const goes = { week: 98, settings: { usageStopPercent: 98 }, items: [item('S1')], log: measured(0.32) }
  const on = folderOf({ ...goes, work: { away } })
  expect([await on.holdsBack(), await on.turn(), on.pushed]).toEqual([false, expect.any(String), []])
  expect(await folderOf().holdsBack()).toBe(false)
  // No item can begin before the requirements are read, and their reader waits for the week like any other agent.
  const unread = folderOf({ items: [item('S1'), item('S2')], session: { way: 'thorough' } })
  expect([await unread.holdsBack(), await unread.turn()]).toEqual([true, expect.stringContaining('the rest of the work waits')])
  // An agent the person's own stop holds waits for them and not for the week, until they lift it.
  for (const stoppedAt of [null, timeAt(now)]) {
    const one = folderOf({ entries: [waits('L-1', 'S9-BUILD', 'go-on')], session: { stoppedAt } })
    expect([stoppedAt, await one.holdsBack()]).toEqual([stoppedAt, stoppedAt === null])
  }
})

test('at the limit itself, where the turns fail, a person who is away hears of it, and the message waits for an answer', async () => {
  const given = { items: [item('S1')], work: { away: { since: timeAt(now) } } }
  const folder = folderOf({ ...given, week: 100, settings: { usageStopPercent: 100 } })
  const failed = { ...ended, reason: 'error' } as const
  for (const time of [1, 2]) {
    await noteTurnEnd(folder.$, failed, run)
    expect([time, folder.submitted, folder.pushed]).toEqual([
      time,
      [],
      [`Nothing new starts in "shop": your weekly limit is reached. Once the week has begun anew, on ${said(23)}, a message of yours lets it go on.`],
    ])
  }
  expect(await folder.turn()).toContain('orchestra stops at 100 %')
  // So does one whose work has no plan, once, whether the share moved during a turn before or not.
  for (const isMoved of [false, true]) {
    const own = builtHere({ ...given, week: 99, settings: { usageStopPercent: 100 } })
    if (isMoved) await own.moves(100)
    own.claude.week = 100
    await noteTurnEnd(own.$, failed, run)
    expect([isMoved, own.pushed]).toEqual([isMoved, folder.pushed])
  }
  // Below it the next turn that is answered says so, and what runs may still go on.
  const below = folderOf({ ...given, week: 99 })
  await noteTurnEnd(below.$, failed, run)
  expect(below.pushed).toEqual([])
})

test('whoever leaves while the week holds the work back reads what it waits for', async () => {
  const holds = 'You count as away now. Agents at work now finish, and your weekly stop holds the rest back.'
  const once = 'once the week has begun anew'
  const on = { settings: { continueAfterReset: true } }
  const cases: readonly (readonly [string, Given, string])[] = [
    ['off', {}, `${holds} It waits for a message of yours ${once}, on ${said(23)}.`],
    [
      'on, in 23 hours',
      on,
      `${holds} It goes on by itself ${once}, on ${said(23)}, if this computer is on and this conversation still open then.`,
    ],
    ['on, in 25 hours', { ...on, resetsAt: inHours(25) }, `${holds} It waits for a message of yours ${once}, on ${said(25)}.`],
    ['no time', { resetsAt: null }, `${holds} It waits for a message of yours ${once}.`],
    ['below the stop', { week: 94 }, awayTexts.goesOnKept],
  ]
  for (const [what, given, says] of cases) {
    const folder = folderOf(given)
    folder.state.set('mode', 'default')
    const { text } = await answerCall(folder.$, makeRegistry(folder.$), callOf('away', 'person', { state: 'on', words: 'Bye' }), run)
    // What runs now needs the mode, whatever the week does with new agents.
    expect([what, text.split('\n\n')[0], text.includes('Switch to auto mode')]).toEqual([what, says, true])
  }
})

test('where the session was to go on by itself and cannot, or can after all, the message comes once more with that', async () => {
  const folder = folderOf({ items: [item('S1')], resetsAt: inHours(25) })
  expect(await folder.turn()).toContain(stopped)
  folder.change(settingsFile, { continueAfterReset: true })
  expect(await folder.turn()).toContain('That is more than a day away, so I do not go on by myself.')
  expect(await folder.turn()).toBeNull()
  await folder.pass(2)
  expect(await folder.turn()).toContain('I go on by myself once the week has begun anew')
  expect(await folder.turn()).toBeNull()
})

// A conversation that builds by itself

/** The same work without a plan, which the conversation builds itself. */
function builtHere(given: Given = {}) {
  const folder = folderOf({ ...given, session: { way: 'simple', ...given.session } })
  folder.files.delete(`${shop}/plan.json`)
  return folder
}

const endsNow = 'Unless the person has just said "run to the limit" or the week has begun anew since, commit what stands, end this turn, and tell them, in these words: "'

test('at the stop a conversation that builds by itself is told to end its turn as soon as Claude Code names the new share', { timeoutMs: loadLimit }, async ($, on) => {
  const engine = makeCaller({ ...worked(me, { conversations: [{ id: me, title: null, since: recorded.createdAt }] }), now })
  const usage: SessionUsage = { startedAt: 0, context: { window: 1_000_000 }, rateLimits: [{ kind: 'seven_day', percentUsed: 81, resetsAt: inHours(23) }] }
  on('session.usage', () => ({ value: usage }))
  const others = ((event: string, ...rest: []) =>
    event === 'session.usage' ? undefined : (on as (...args: unknown[]) => unknown)(event, ...rest)) as unknown as typeof on
  answerFrom(engine, others, me)
  mock.env(on, { HOME: '/home/ada' })
  mock.clock(on, { now })
  on('agent.list', () => ({ value: [] }))
  on('tool.register', () => ({ deny: 'it is only listed' }))
  const told: string[] = []
  on('session.append', (_$, e, next) => {
    told.push(JSON.stringify(e.message))
    return next(e)
  })
  await $.session.start({ cwd: '/shop', surface: null, isInteractive: true })
  for (const time of [1, 2]) {
    await $.session.measure({ ...usage, changed: ['rateLimits'] })
    expect([time, told, faultsIn(engine)]).toEqual([time, [expect.stringContaining('commit what stands, end this turn')], []])
  }
})

test('it hears the message on the stop once for each week and stop, and the end of that turn does not say it again', async () => {
  const folder = builtHere()
  expect(await folder.moves(94)).toEqual([])
  expect(await folder.moves(95)).toEqual([
    `${endsNow}95 % of your weekly limit is used, and orchestra stops at 95 %. So no new agent starts, and the rest of the work waits. ` +
      `To go on now all the same, say "run to the limit". Once the week has begun anew, on ${said(23)}, write me a message here and I go on, ` +
      'or say now that I should go on by myself then, for which this computer has to stay on and this conversation open. ' +
      'If this conversation is closed by then, type `/orchestra:start` in a new one."',
  ])
  expect([await folder.moves(96), await folder.turn(), faultsIn(folder)]).toEqual([[], null, []])
  // A stop they raise is another one, and to the limit nothing is said below it.
  folder.change(settingsFile, { usageStopPercent: 97 })
  expect(await folder.moves(97)).toEqual([expect.stringContaining('orchestra stops at 97 %')])
  folder.change(settingsFile, { usageStopPercent: 100 })
  expect(await folder.moves(99)).toEqual([])
  // So is that of the next week.
  folder.change(settingsFile, { usageStopPercent: 97 })
  folder.claude.resetsAt = inHours(23 + 168)
  expect(await folder.moves(98)).toEqual([expect.stringContaining('orchestra stops at 97 %')])

  // Whoever is away hears of it on the phone.
  const away = builtHere({ work: { away: { since: timeAt(now) } } })
  await away.moves(96)
  // The end of that turn, at which nothing else is due, does not say something else of the same standstill.
  for (let round = 0; round < 2; round += 1) await noteTurnEnd(away.$, ended, run)
  expect(away.pushed).toEqual(['Nothing new starts in "shop": your weekly stop of 95 % is reached. Open the conversation to say how it goes on.'])
})

test('a work with a plan, one that is stopped or over and a chat beside one hear nothing in the middle of a turn', async () => {
  const cases: readonly (readonly [string, ReturnType<typeof folderOf>])[] = [
    ['a plan', folderOf({ items: [item('S1')] })],
    ['a plan that nobody has filled yet', builtHere({ work: { kind: 'plan' } })],
    ["the person's stop", builtHere({ session: { stoppedAt: timeAt(now) } })],
    ['between two sessions', builtHere({ session: { end: timeAt(now) } })],
  ]
  for (const [what, folder] of cases) expect([what, await folder.moves(96), faultsIn(folder)]).toEqual([what, [], []])
  const chat = builtHere()
  chat.files.delete(held)
  chat.state.delete('heldWork')
  expect([await chat.moves(96), faultsIn(chat)]).toEqual([[], []])
})

test('what it left at the stop goes on after the reset where the message said so, with nobody away', async () => {
  for (const [what, continueAfterReset, hours, goesOn] of [
    ['on, in 23 hours', true, 23, 1],
    ['off', false, 23, 0],
    ['on, but told that the reset lies too far ahead', true, 25, 0],
  ] as const) {
    const folder = builtHere({ settings: { continueAfterReset }, resetsAt: inHours(hours) })
    const [message] = await folder.moves(96)
    expect([what, message?.includes('I go on by myself once the week has begun anew')]).toEqual([what, goesOn === 1])
    // By the end of a later turn the reset may have come near.
    await folder.pass(2)
    await folder.turn()
    folder.claude.week = 1
    await folder.pass(24)
    expect([what, folder.submitted.length, folder.submitted.join().includes(weekStopTexts.goOn), faultsIn(folder)]).toEqual([what, goesOn, goesOn === 1, []])
  }
  // One that heard of no stop waits for the person as at any other time.
  const unheard = builtHere({ settings: { continueAfterReset: true } })
  await unheard.turn()
  unheard.claude.week = 1
  await unheard.pass(24)
  expect(unheard.submitted).toEqual([])
})

// The timer

test('after the reset the session goes on by itself where the person lets it and something is left, and else not', async () => {
  const on = { continueAfterReset: true }
  const left: Given = {
    settings: on,
    items: [item('S1')],
    entries: [waits('L-1', 'S9-BUILD', 'reset'), waits('L-2', 'S8-BUILD', 'reset', 'Dispatch S8-BUILD: make the same call.')],
  }
  type Folder = ReturnType<typeof folderOf>
  const cases: readonly (readonly [string, Given, (folder: Folder) => unknown, boolean])[] = [
    ['on, in 23 hours', left, () => null, true],
    ['on, in 25 hours', { ...left, resetsAt: inHours(25) }, () => null, false],
    ['a reset gone by', { ...left, resetsAt: inHours(-1) }, () => null, false],
    ['never turned on', { ...left, settings: {} }, () => null, false],
    ['turned on later', { ...left, settings: {} }, (one) => one.change(settingsFile, on), true],
    ['turned off since', left, (one) => one.change(settingsFile, { continueAfterReset: false }), false],
    ["the person's stop", left, (one) => one.change(`${shop}/work.json`, { sessions: [{ ...recorded.sessions[0], stoppedAt: timeAt(now) }] as unknown as JsonObject[] }), false],
    ['nothing left', { settings: on }, () => null, false],
    ['a clear', left, (one) => ((one.claude.id = 'after-the-clear'), one.change(held, { conversation: 'after-the-clear' })), false],
    ['another conversation', left, (one) => one.change(held, { conversation: 'other' }), false],
    ['the stop raised, and a turn since', left, (one) => (one.change(settingsFile, { usageStopPercent: 99 }), one.turn()), false],
    ['a second turn at the stop', left, (one) => one.turn(), true],
  ]
  for (const [what, given, then, goesOn] of cases) {
    const folder = folderOf(given)
    await folder.turn(false)
    await then(folder)
    await folder.pass(23)
    expect([what, folder.submitted]).toEqual([what, []])
    folder.claude.week = 'none'
    await folder.pass(3)
    expect([what, folder.submitted.length, faultsIn(folder)]).toEqual([what, goesOn ? 1 : 0, []])
    if (!goesOn) continue
    const [text] = folder.submitted
    expect(text).toContain(`- L-1: ${heldText('S9-BUILD')}`)
    expect(text).toContain('S1 can begin')
    // The end of this turn names it and closes it. Named twice, it would go out twice.
    expect(text).not.toContain('L-2')
  }
})

test('a work without a plan that the person leaves at the stop goes on by itself after the reset, as the reply says', async () => {
  for (const [continueAfterReset, goesOn] of [[true, 1], [false, 0]] as const) {
    const folder = folderOf({ settings: { continueAfterReset }, session: { way: 'simple' } })
    folder.files.delete(`${shop}/plan.json`)
    await answerCall(folder.$, makeRegistry(folder.$), callOf('away', 'person', { state: 'on', words: 'Bye' }), run)
    await noteTurnEnd(folder.$, ended, run)
    folder.claude.week = 1
    await folder.pass(24)
    expect([continueAfterReset, folder.submitted.length, folder.submitted.join().includes(dueTexts.alone)]).toEqual([continueAfterReset, goesOn, goesOn === 1])
  }
})

// The handback and the start

test('the handback says how much of the week is used where a next session is planned whose agents would wait', async () => {
  const next: PlannedSession = { number: 2, name: 'shop-2', state: 'planned', specification: null, preconditions: [] }
  const isUsed = 'of your weekly limit is used, and your stop is 95 %.'
  const unless = 'unless you say "run to the limit" there.'
  const cases = [
    [96, next, `96 % ${isUsed} If you start \`shop-2\` before ${said(23, ' ')}, its agents cannot start before then, ${unless}`],
    [95, next, `95 % ${isUsed} If you start \`shop-2\` before ${said(23, ' ')}, its agents cannot start before then, ${unless}`],
    // At the limit itself no word lets them start.
    [100, next, `100 % ${isUsed} If you start \`shop-2\` before ${said(23, ' ')}, its agents cannot start before then.`],
    [94, next, null],
    ['none', next, null],
    [96, null, null],
  ] as const
  for (const [week, planned, sentence] of cases) {
    const { $, asked } = folderOf({ week })
    const part = endParts($).find(({ name }) => name === endWeekStopStep)
    const call = await makeScope($, run)
    const facts = { call, next: planned } as unknown as EndFacts
    expect([week, part?.kind === 'section' ? await part.text(facts) : part, asked]).toEqual([week, sentence, []])
  }
})

test('a start names the stop from 10 points below it on, says above it what still goes out, and where no limit can be read', async () => {
  const change = 'To change that, type `/orchestra:setup`."'
  const near = (week: number): string =>
    `Say in the playback, or in the question "Shall I build this?": "No new work begins once 90 % of your weekly limit is used; ${String(week)} % is used now. ${change}`
  const above = (week: number, follows: string): string =>
    `Say in the playback, or in the question "Shall I build this?": "${String(week)} % of your weekly limit is used, and no new work begins from 90 % on, ${follows} ${change}`
  const fits: Given = { items: [item('S1')], log: measured(0.32) }
  const cases: readonly (readonly [Given, unknown])[] = [
    [{ week: 84 }, near(84)],
    [{ week: 80 }, near(80)],
    [{ week: 79.9 }, null],
    [{ week: 91 }, above(91, `so no new agent starts before ${said(23)}.`)],
    [{ week: 91, resetsAt: null }, above(91, 'so no new agent starts before the week begins anew.')],
    [{ week: 91, ...fits }, above(91, 'but what is left of this session still goes out.')],
    [{ week: 'none' }, expect.stringContaining('"Shall I build this?": "No usage limit is read on this account, so nothing stops by itself; a spending limit is set with your provider." Give there how many agents')],
    [{ week: 'unread' }, null],
  ]
  for (const [given, line] of cases) {
    const { $ } = folderOf({ ...given, settings: { usageStopPercent: 90 } })
    const view = { states: [], ended: [], goesOn: true, isUntyped: false, byHand: null, unreadable: [] }
    const part = startParts($, view).find(({ name }) => name === 'the week')
    const lines = await part?.lines((await makeScope($, run)) as Call)
    expect([given, lines]).toEqual([given, line === null ? [] : [line]])
  }
})

test('a start at the stop gives the message on it for the reply, and the end of that turn does not say it again', async () => {
  const left = { items: [item('S1'), item('S2')] }
  const reached = 'so no new agent starts before'
  const cases: readonly (readonly [string, Given, string])[] = [
    ['work is left', left, `Tell the person in the reply that ends this turn, in these words: "${stopped} To go on now all the same, say "run to the limit".`],
    ['an agent runs', { ...left, helpers: [helper('S2-BUILD')] }, reached],
    ["the person's stop", { ...left, session: { stoppedAt: timeAt(now) } }, reached],
    ['between two sessions', { ...left, session: { end: timeAt(now) } }, reached],
  ]
  for (const [what, given, says] of cases) {
    const folder = folderOf(given)
    const view = { states: [], ended: [], goesOn: true, isUntyped: false, byHand: null, unreadable: [] }
    const part = startParts(folder.$, view).find(({ name }) => name === 'the week')
    const [line, ...more] = (await part?.lines((await makeScope(folder.$, run)) as Call)) ?? []
    expect([what, line, more]).toEqual([what, expect.stringContaining(says), []])
    expect([what, await folder.turn()]).toEqual([what, null])
  }
})
