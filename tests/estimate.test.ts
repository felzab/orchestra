// `estimate` as it answers: the likely end over the counted minutes, the four states in words, the work that does not fit
// into the week, the lines it leaves in the log, and the command somebody types in the conversation at work or beside it.
import type { EngineInterface } from 'claude-code'
import { expect, test } from 'claude-code/testing'
import type { Reach } from '../mod/core/likely.ts'
import type { Helper, LogLine, Plan, PlannedItem, Session, Work } from '../mod/core/records.ts'
import { timeAt } from '../mod/core/time.ts'
import type { Caller, JsonObject } from '../mod/core/types.ts'
import { answerCommand } from '../mod/events/command.ts'
import { answerCall } from '../mod/ops/do.ts'
import { makeRegistry } from '../mod/ops/registry.ts'
import { estimateTexts } from '../mod/text/estimate.ts'
import { callOf, data, held, logged, makeCaller, me, recorded, run } from './caller.ts'

/** Noon of a Friday on the clock of the computer that runs this. */
const now = new Date(2026, 0, 2, 12).getTime()
/** The moment so many minutes from now. */
const at = (minutes: number): string => timeAt(now + minutes * 60_000)
const monday = new Date(2026, 0, 5, 4).toISOString()

const item = (id: string, given: Partial<PlannedItem> = {}): PlannedItem => ({
  ...{ id, title: id, paths: [`src/${id}.ts`], requirements: [], premises: [] },
  ...given,
})
const agent = (on: string, job: string, given: Partial<Helper> = {}): Helper => ({
  ...{ name: `${on}-${job}`, session: 'shop-2', state: 'reported', report: 'a.md', item: on, job },
  ...given,
})
const running = { state: 'running', report: null } as const
const line = (kind: string, fields: JsonObject, session = 'shop-2'): LogLine => ({
  ...{ at: at(0), kind, session, conversation: me },
  ...fields,
})
/** The week took two points for four agents of the session before. */
const week = [['start', 10, 0], ['end', 12, 4]].map(([when = '', percent = 0, agents = 0]) =>
  line('usage', { when, percent, agents, resetsAt: monday, stop: 80, at: at(-600) }, 'shop-1'),
)
/** An agent with the line of its first report, `minutes` after it went out. */
const measured = (name: string, job: string, minutes: number, given: Partial<Helper> = {}) => ({
  helper: agent('S1', job, { name, dispatchedAt: at(-300), ...given }),
  line: line('reported', { at: at(-300 + minutes), agent: name, round: 1 }, given.session),
})
const old = { session: 'shop-1', item: 'S9' }

interface Given {
  readonly kind?: Work['kind']
  readonly plan?: Partial<Plan>
  readonly change?: Partial<Session>
  readonly helpers?: readonly Helper[]
  readonly lines?: readonly LogLine[]
  /** What the one open entry of the ledger waits for: the message that sends a writer back. */
  readonly waitsFor?: string
  /** The week as Claude Code gives it, or `none` for an account without a weekly window. */
  readonly percent?: number | 'none'
  /** When the week begins anew. */
  readonly resetsAt?: string
  /** The person's stop, and whether the work goes on by itself once the week begins anew. */
  readonly stop?: number
  readonly goesOn?: boolean
  /** Whose the folder is. */
  readonly holder?: string
}

const back = (trigger: string) => ({
  ...{ id: 'L-1', at: at(0), event: 'open', kind: 'message', text: 'Send it back.', holder: 'coordinator' },
  ...{ trigger, agent: 'S1-BUILD' },
})
const ruling = { number: 1, at: at(0), session: 'shop-2', question: null, options: [], answer: 'So.', reach: 'work', source: 'chat' }
const rulingsPath = `${data}/shop/rulings.jsonl`
const stopAt = (stop: number, goesOn = false): string =>
  `${JSON.stringify({ ...ruling, sets: { usageStopPercent: stop, continueAfterReset: goesOn } })}\n`

/** A folder in whose second session a conversation works. */
function shop({ kind = 'build', plan = {}, change = {}, helpers = [], lines = [], percent, waitsFor, stop = 80, goesOn = false, holder = me, resetsAt = monday }: Given) {
  const [first] = recorded.sessions
  const second = { number: 2, name: 'shop-2', branch: 'shop-2', way: 'normal', end: null, ...change }
  const engine = makeCaller({
    now,
    files: {
      [held]: JSON.stringify({ conversation: holder, title: null, work: 'shop' }),
      [`${data}/shop/work.json`]: JSON.stringify({ ...recorded, kind, sessions: [{ ...first, end: at(-600) }, { ...first, ...second }] }),
      [`${data}/shop/plan.json`]: JSON.stringify({ format: 1, sessions: [], ...plan }),
      ...Object.fromEntries(helpers.map((one) => [`${data}/shop/agents/${one.name}.json`, JSON.stringify(one)])),
      ...(lines.length === 0 ? {} : { [`${data}/shop/log/0001.jsonl`]: lines.map((one) => `${JSON.stringify(one)}\n`).join('') }),
      ...(waitsFor === undefined ? {} : { [`${data}/shop/ledger/0001.jsonl`]: `${JSON.stringify(back(waitsFor))}\n` }),
      [rulingsPath]: stopAt(stop, goesOn),
    },
  })
  const seen = { percent }
  const usage = () =>
    Promise.resolve({
      rateLimits: typeof seen.percent === 'number' ? [{ kind: 'seven_day', percentUsed: seen.percent, resetsAt }] : [],
      ...(seen.percent === undefined ? {} : { promptCache: {} }),
    })
  const own = { agent: { list: () => Promise.resolve([]) }, session: { ...engine.$.session, usage } }
  const $ = { ...engine.$, ...own } as unknown as EngineInterface
  return {
    ...engine,
    $,
    seen,
    estimate: async (caller: Caller = 'coordinator') => (await answerCall($, makeRegistry($), callOf('estimate', caller), run)).text,
    type: () =>
      answerCommand(
        $,
        { command: 'orchestra:estimate', args: '', origin: { kind: 'composer' }, presentation: { isFullscreen: false, columns: 40 } },
        run,
      ),
  }
}

/** Five items with two edges, and a sixth that was given up. */
const five = [
  item('S1', { landed: '0a1b2c3' }),
  item('S2'),
  item('S3', { after: ['S1', 'S6'] }),
  item('S4', { after: ['S2'] }),
  item('S5'),
  item('S6', { dropped: 'Nobody needs it.' }),
]
const built = measured('S1-BUILD', 'build', 20)
const measures = [
  built,
  // An earlier session counts only for a job that none of this one has reported on.
  measured('OLD-BUILD', 'build', 60, old),
  ...Object.entries({ 'review-code': 10, 'review-words': 5, 'review-proof': 15, 'review-intent': 25, exercise: 30 }).map(
    ([job, minutes]) => measured(`OLD-${job}`, job, minutes, old),
  ),
]
const atWork = [
  // It takes up the work of one whose report was sent back.
  agent('S2', 'build', { ...running, dispatchedAt: at(-12) }),
  agent('S2', 'build', { name: 'S2-BUILD', dispatchedAt: at(-90) }),
  // It has worked for longer than its job takes.
  agent('S5', 'build', { ...running, dispatchedAt: at(-35) }),
  // S1 was read before it landed.
  agent('S1', 'review-code'),
  // It ended without a report, so it measures nothing and its item is to be built anew.
  agent('S3', 'build', { state: 'stopped', report: null, dispatchedAt: at(-200) }),
]
/** The session before ran six agents for 60 minutes where it had counted 3 for 30, so twice of both. */
const before = line('counted', { at: at(-301), minutes: 30, agents: 3, parts: 9 }, 'shop-1')
const planted = {
  plan: { items: five },
  helpers: [...measures.map(({ helper }) => helper), ...atWork],
  // A repair measures nothing.
  lines: [before, ...measures.map((one) => one.line), line('reported', { at: at(-20), agent: 'S1-BUILD', round: 2 })],
} satisfies Given

const unknownShare = { kind: 'share', points: null } as const
/** Twice the counted figure, with the half and the one and a half times of it. */
const twice = (count: number): Reach => ({ from: count, likely: 2 * count, to: 3 * count })
const ends = (minutes: number, all = 5, open = 4): string =>
  estimateTexts.ends(
    { basis: 'last', minutes: twice(minutes), agents: twice(0) },
    { parts: { all, open, planned: 0, isBegun: true }, points: null, now, pause: null },
  )

test('the end is twice the one the plan gives by hand, over the jobs that were measured', async () => {
  const build = ['build', 'build'] as const
  const reads = ['review-code', 'build', 'review-code', 'build', 'review-code', 'review-code'] as const
  const whole = ['review-intent', 'review-code', 'review-words', 'review-proof', 'exercise'] as const
  const landed = five.map((one) => ({ ...one, landed: '0a1b2c3' }))
  const reported = measures.map(({ helper }) => helper)
  const quick = { way: 'quick' } as const
  const stopped = { stoppedAt: at(-5) }
  const over = { change: quick, plan: { items: landed }, helpers: reported }
  const repair = measured('OLD-FIX', 'fix', 12, old)
  const repairs = {
    helpers: [...reported, agent('S1', 'fix', { ...running, name: 'S1-FIX', dispatchedAt: at(-3) })],
    lines: [...planted.lines, repair.line],
  }
  const words = measured('OLD-WORDS', 'review-words', 5, old)
  const readers = Array<string>(5).fill('review-code')
  const unread = planted.lines.filter((one) => one.agent !== 'OLD-review-code')
  const some = (...ids: readonly string[]) => ({ items: five.filter(({ id }) => ids.includes(id)) })
  const cases: readonly (readonly [string, Given, readonly string[]])[] = [
    // S2 has 8 of its 20 minutes left, and S4 takes 20 behind it.
    ['quick', { change: quick }, [ends(28), estimateTexts.toCome(build, unknownShare)]],
    // S2 8 and 10, S4 20 and 10, and at the end 30 for the longest of those who take the whole.
    ['thorough', { change: { way: 'thorough' } }, [ends(78), estimateTexts.toCome([...reads, ...whole], unknownShare)]],
    ['billed by use', { change: quick, percent: 'none' }, [ends(28), estimateTexts.toCome(build, { kind: 'use', model: 'opus' })]],
    ['held by the week', { change: quick, percent: 96 }, [estimateTexts.held(twice(28), false), estimateTexts.toCome(build, unknownShare)]],
    ['held by the person', { change: { ...quick, ...stopped } }, [estimateTexts.held(twice(28), true), estimateTexts.toCome(build, unknownShare)]],
    ['a job nobody has measured', { lines: unread }, [ends(28), estimateTexts.toCome([...reads, 'review-code'], unknownShare, readers)]],
    ['no job measured', { lines: [] }, [estimateTexts.notMeasured(['review-code', 'build'])]],
    // The minutes of S2 are those of an agent at work, which no stop holds.
    [
      'only the agent at work measured, while the stop stands',
      { change: stopped, lines: unread, plan: some('S1', 'S2') },
      [estimateTexts.noEndNow(true), estimateTexts.notMeasured(['review-code'])],
    ],
    // S5 is due now, and its reader and that of the whole take 10 each. A work of two parts can take three times as long.
    ['one that is late', { plan: some('S1', 'S5') }, [ends(20, 2, 1), estimateTexts.toCome(['review-code', 'review-code'], unknownShare)]],
    ['nothing but one that is late', { change: quick, plan: some('S1', 'S5'), helpers: planted.helpers.filter((one) => one.item !== 'S2') }, [ends(0, 2, 1), estimateTexts.lastOnes]],
    [
      'a review',
      { ...over, kind: 'review', change: {}, plan: { items: [item('S1', { paths: [] }), item('S2', { paths: [] })] } },
      [ends(20, 2, 2), estimateTexts.toCome(['review-code', 'review-code', 'review-code'], unknownShare)],
    ],
    ['no item', { plan: {} }, [estimateTexts.noItem]],
    ['between two sessions', { change: { end: at(0) } }, [estimateTexts.noSession]],
    ['all done', over, [estimateTexts.nothingLeft]],
    // The level calls for no repair, and one waits all the same.
    ['a repair the week holds', { ...over, percent: 96, waitsFor: 'reset' }, [estimateTexts.held(null, false)]],
    ["a repair the person's stop holds", { ...over, change: { ...quick, ...stopped }, waitsFor: 'go-on' }, [estimateTexts.held(null, true)]],
    ['the same with an agent at work', { ...over, ...repairs, percent: 96, waitsFor: 'reset' }, [estimateTexts.held(null, false)]],
    ['a repair nothing holds any more', { ...over, percent: 3, waitsFor: 'reset' }, [estimateTexts.nothingLeft]],
    // Every item landed and was read, and what was found is being repaired. The week lets that end.
    ['a repair at work', { ...over, helpers: [...repairs.helpers, repair.helper], lines: repairs.lines, percent: 96 }, [ends(9, 5, 0), estimateTexts.lastOnes]],
    // Sent again a minute ago, it has 11 of the 12 minutes left, whenever it first went out.
    [
      'a repair sent again',
      {
        ...over,
        helpers: [...reported, repair.helper, agent('S1', 'fix', { ...running, name: 'S1-FIX', rounds: 2, dispatchedAt: at(-130) })],
        lines: [...repairs.lines, line('messaged', { at: at(-1), agent: 'S1-FIX', round: 2 })],
      },
      [ends(11, 5, 0), estimateTexts.lastOnes],
    ],
    ['a repair nobody has measured', { ...over, helpers: repairs.helpers }, [estimateTexts.notMeasured(['fix'])]],
    // The reader is late, and nobody knows how long the repair that has just begun takes.
    [
      'a repair nobody has measured beside one that is late',
      { ...over, helpers: [...repairs.helpers, agent('S9', 'review-code', { ...running, name: 'LATE', dispatchedAt: at(-12) })] },
      [estimateTexts.notMeasured(['fix'])],
    ],
    // The coordinator built S1 itself, so nobody knows how long the others take to build.
    [
      'building to come that nobody has measured',
      { plan: some('S1', 'S2', 'S3'), helpers: [agent('S1', 'review-code', { name: 'B', dispatchedAt: at(-300) })], lines: [measured('B', 'review-code', 10).line] },
      [estimateTexts.notMeasured(['build', 'build'])],
    ],
    // One reader stands for the other, and only the other was measured.
    [
      'a reader of the other kind',
      {
        plan: { items: [item('S1', { paths: ['docs/a.md'] })] },
        helpers: [built.helper, ...measures.slice(1, 2).map(({ helper }) => helper), words.helper, agent('S1', 'review-code', { ...running, dispatchedAt: at(-1) })],
        lines: [before, built.line, ...measures.slice(1, 2).map((one) => one.line), words.line],
      },
      [estimateTexts.notMeasured(['review-code'])],
    ],
  ]
  for (const [name, given, said] of cases) {
    expect([name, await shop({ ...planted, ...given }).estimate()]).toEqual([name, said.join('\n\n')])
  }
  const cut = shop(planted)
  cut.files.set(`${data}/shop/agents/CUT.json`, '{')
  expect((await cut.type())?.exitCode).toBe(1)
})

/** Six items of which `landed` have landed, in a first session whose builder took 60 minutes and whose reader 20. */
const first = (landed: number, helpers: readonly ReturnType<typeof measured>[]): Given => ({
  plan: { items: Array.from({ length: 6 }, (_none, index) => item(`S${String(index + 1)}`, index < landed ? { landed: '0a1b2c3' } : {})) },
  helpers: helpers.map(({ helper }) => helper),
  lines: helpers.map((one) => one.line),
})
const both = [measured('A', 'build', 60), measured('B', 'review-code', 20)]
const notIn = 'Not counted: time spent waiting for your answers, with the computer off or with the week used up.'

test('each state is said in words, and a first session names no time before one was built and read', async () => {
  const said = async (given: Given) => (await shop(given).estimate()).split('\n\n')[0]
  const plan = 'The plan calls for 13 agents on 6 parts so far, and repairs usually add more. A time can come once the first part is done.'
  for (const helpers of [[], both.slice(0, 1)]) {
    expect(await said(first(0, helpers))).toBe(`There is no measured figure yet of when this is done. ${plan}`)
  }
  // Of one part no time comes before it is done, so none is promised.
  expect(await said({ plan: { items: [item('S1')] } })).toBe(
    'There is no measured figure yet of when this is done. The plan calls for 2 agents on 1 part so far, and repairs usually add more.',
  )
  // Five more to build at once and to read, and one reader of the whole: 60, 20 and 20.
  expect(await said(first(1, both))).toBe(
    '1 of 6 parts is done. The rest takes at least 1.5 hours, with repairs often several times that. A likely time comes once 2 parts are done.',
  )
  expect(await said(first(2, both))).toBe(
    'As a rough guess, this is done today around 20:30, in about 8.5 hours; it can take between 1.5 and 13 hours. ' +
      `Based on the measured times of the agents so far. ${notIn}`,
  )
  // Behind a session that took five times what it counted, for each agent half a point of the week.
  const later = { ...first(0, both), lines: [...week, line('counted', { at: at(-301), minutes: 5, agents: 1, parts: 9 }, 'shop-1')] }
  const olds = [measured('OLD-1', 'build', 60, old), measured('OLD-2', 'review-code', 20, old), ...[3, 4, 5].map((n) => measured(`OLD-${String(n)}`, 'exercise', 9, old))]
  const third = { ...later, helpers: olds.map(({ helper }) => helper), lines: [...later.lines, ...olds.map((one) => one.line)] }
  expect(await said({ ...third, percent: 10 })).toBe(
    'This will probably be done today around 20:30, in about 8.5 hours; it can take between 4 and 13 hours. ' +
      `The rest will use about 33 % of your week, perhaps 16 to 49 %. Based on how an earlier session went. ${notIn}`,
  )
  const paragraphs = (await shop({ ...third, percent: 69 }).estimate()).split('\n\n')
  expect(paragraphs.slice(0, 3)).toEqual([
    'This will probably not fit into your week: 69 % is used, and the rest needs about 33 % more, perhaps 16 to 49 %. ' +
      'At 80 % the work pauses. From Monday at 04:00 it can go on once you write. What is finished by then stays.',
    'Without the pause at your weekly stop this would probably be done today around 20:30, in about 8.5 hours; it can take between 4 and 13 hours. ' +
      `Based on how an earlier session went. ${notIn}`,
    estimateTexts.askFirst,
  ])
  // The pause comes after 169 minutes. It goes on by itself where at most a day is left then until the week begins anew.
  const goesOn = { ...third, percent: 69, goesOn: true }
  expect(await shop(goesOn).estimate()).toContain(' From Monday at 04:00 it can go on once you write. What')
  expect(await shop({ ...goesOn, resetsAt: at(20 * 60) }).estimate()).toContain(
    ' At 80 % the work pauses and goes on by itself from Saturday at 08:00, if this computer is on and this conversation open. What',
  )
})

test('a time is told as somebody says it', () => {
  const said = (from: number, likely: number, to: number): string => {
    const agents = { from: 0, likely: 0, to: 0 }
    const parts = { all: 6, open: 6, planned: 6, isBegun: true }
    return estimateTexts.ends({ basis: 'last', minutes: { from, likely, to }, agents }, { parts, points: 1, now, pause: null }).split(' Based on')[0] ?? ''
  }
  const done = 'This will probably be done'
  expect([said(0, 0, 0), said(1, 2, 3), said(23, 46, 69), said(500, 1000, 1500), said(1500, 3000, 4500), said(5000, 10_000, 15_000)]).toEqual([
    `${done} any moment now; it has already taken longer than usual.`,
    // A range that is told as the time itself is none, and a time of the clock would be past before it is read.
    `${done} in about 5 minutes.`,
    `${done} today around 12:45, in about 45 minutes; it can take between 25 minutes and 1 hour.`,
    `${done} tomorrow around 04:30, in about 17 hours; it can take between 8.5 and 25 hours.`,
    `${done} on Sunday around 14:00, in about 50 hours; it can take between 25 and 75 hours.`,
    `${done} on ${at(10_000).slice(0, 10)} around 10:30, in about 167 hours; it can take between 83 and 250 hours.`,
  ])
})

test('the first count and the first end stand in the log once, and only for the coordinator that works here', async () => {
  const write = (engine: ReturnType<typeof shop>, given: Given) => {
    for (const one of given.helpers ?? []) engine.files.set(`${data}/shop/agents/${one.name}.json`, JSON.stringify(one))
    const path = `${data}/shop/log/0001.jsonl`
    const lines = (given.lines ?? []).map((one) => `${JSON.stringify(one)}\n`)
    engine.files.set(path, `${engine.files.get(path) ?? ''}${lines.join('')}`)
  }
  const linesOf = (engine: ReturnType<typeof shop>, kind: string) =>
    (engine.files.get(`${data}/shop/log/0001.jsonl`) ?? '')
      .split('\n')
      .flatMap((text) => (text === '' ? [] : [JSON.parse(text) as LogLine]))
      .filter((one) => one.kind === kind)
  const one = shop(first(0, []))
  await one.estimate('person')
  expect(logged(one)).toEqual([])
  await one.estimate()
  expect([linesOf(one, 'counted'), linesOf(one, 'toldEnd')]).toMatchObject([[{ minutes: 0, agents: 13, parts: 6 }], []])
  // Both have reported, and the plan is cut to two parts, of which a rough time is told.
  write(one, first(0, both))
  one.files.set(`${data}/shop/plan.json`, JSON.stringify({ format: 1, sessions: [], items: [item('S1'), item('S2')] }))
  await one.estimate('person')
  expect(linesOf(one, 'toldEnd')).toEqual([])
  await one.estimate()
  write(one, { helpers: [agent('S2', 'build', { name: 'C' })] })
  await one.estimate()
  expect(linesOf(one, 'counted')).toHaveLength(1)
  // 60 to build S2, 20 to read it and 20 for the whole, one and a half times.
  expect(linesOf(one, 'toldEnd')).toMatchObject([{ end: at(150) }])
})

test('that the work does not fit is told once, and again once the stop or the extra usage has changed', async () => {
  const path = `${data}/shop/work.json`
  const given = { ...planted, lines: [...week, ...planted.lines], change: { way: 'thorough' } as const, stop: 98 }
  // 11 agents are to come, so 22 at half a point each.
  const one = shop({ ...given, percent: 88 })
  const has = async (caller?: Caller) => {
    const text = await one.estimate(caller)
    // Whatever was told before, no end is named as if the pause did not come.
    expect([text.includes('This will probably be done'), text.includes('Without the pause at your weekly stop')]).toEqual([false, true])
    // The moment the week begins anew is named once, whichever sentence holds it.
    expect([text.split('Monday at 04:00').length, text.includes(' With it, not before Monday at 04:00. The rest')]).toEqual([2, !text.includes('will probably not fit')])
    return [text.includes(' % is used, and the rest needs about 11 % more'), text.includes(estimateTexts.askFirst)]
  }
  expect(await has()).toEqual([true, true])
  // The week fills further.
  one.seen.percent = 93
  expect(await has()).toEqual([false, false])
  // The person who asks for it is told each time, and asked nothing.
  expect(await has('person')).toEqual([true, false])
  one.files.set(rulingsPath, stopAt(97))
  expect(await has()).toEqual([true, true])
  expect(await has()).toEqual([false, false])
  const work = JSON.parse(one.files.get(path) ?? '') as Work
  const extra = work.sessions.map((session) => ({ ...session, mayUseCredits: true }))
  one.files.set(path, JSON.stringify({ ...work, sessions: extra }))
  expect(await has()).toEqual([true, true])

  // One that ran to the limit is told and not asked, and extra usage carries it past the limit.
  const limit = (mayUseCredits: boolean) => shop({ ...given, percent: 95, stop: 100, change: { ...given.change, mayUseCredits } }).estimate()
  expect([await limit(false), await limit(true)].map((text) => [text.includes('will probably not fit'), text.includes(estimateTexts.askFirst)])).toEqual([[true, false], [false, false]])
  expect(await shop({ ...given, percent: 60 }).estimate()).not.toContain('not fit')
  expect([estimateTexts.lastOnes, ...estimateTexts.leftOut(['review-code', 'review-code', 'fix'])]).toEqual([
    'No further agent is planned after those at work now; repairs can still follow.',
    'Not counted yet: 2 agents that read the code and 1 agent that repairs, so it will take longer.',
  ])
  // Of these 156 minutes 60 fall into this week.
  expect(await shop({ ...given, percent: 88, resetsAt: at(60) }).estimate()).not.toContain('not fit')
})

test('an end that moved says from which one, by the clock of the day it was told for, and that the plan has grown', async () => {
  const told = (move: 'later' | 'earlier' | 'gone', end: number, hasGrown = false): string =>
    estimateTexts.moved(move, { session: 'shop-2', end: at(end), parts: 3, isLeast: false }, now, hasGrown)
  expect([told('later', 60), told('later', 60, true), told('earlier', 26 * 60), told('later', -13 * 60), told('gone', 60, true)]).toEqual([
    'Later than I said (around 13:00): ',
    'Later than I said (around 13:00), since the plan has grown: ',
    'Earlier than I said (tomorrow around 14:00): ',
    'Later than I said (yesterday around 23:00): ',
    'The time I said (around 13:00) no longer holds, since the plan has grown: ',
  ])

  // Three parts are told a rough time, and with six it goes, since a quarter of them has to land first.
  const one = shop({ ...first(0, both), plan: { items: ['S1', 'S2', 'S3'].map((id) => item(id)) } })
  // The person who types it has been told it as well.
  expect(await one.estimate('person')).toStartWith('As a rough guess, this is done today around 14:30')
  one.files.set(`${data}/shop/plan.json`, JSON.stringify({ format: 1, sessions: [], ...first(0, []).plan }))
  expect(await one.estimate()).toStartWith('The time I said (around 14:30) no longer holds, since the plan has grown: 0 of 6 parts are done.')
  expect(await one.estimate()).toStartWith('0 of 6 parts')

  // Behind a told time no figure is left, since nobody has read yet and the builder is late.
  const late = shop({
    plan: { items: [item('S1')] },
    helpers: [measures[1], measures[3]].flatMap((past) => (past === undefined ? [] : [past.helper])).concat(agent('S1', 'build', { ...running, dispatchedAt: at(-90) })),
    lines: [before, ...[measures[1], measures[3]].flatMap((past) => (past === undefined ? [] : [past.line])), line('toldEnd', { at: at(-40), end: at(-5) })],
  })
  expect(await late.estimate()).toStartWith('The time I said (around 11:55) no longer holds: There is no measured figure yet of when the work ends')
})

test('typed beside the conversation at work it says the same, and that it asked for no look, and writes nothing', async () => {
  const own = shop(planted)
  const other = shop({ ...planted, holder: 'other' })
  const files = new Map(other.files)
  const answer = await other.type()
  expect(answer).toEqual({ exitCode: 0, text: [(await own.type())?.text, estimateTexts.notFromHere].join('\n\n') })
  expect(answer?.text).toContain(ends(28 + 10 + 10 + 10))
  expect(new Map(other.files)).toEqual(files)
})
