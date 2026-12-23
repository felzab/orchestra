// The forecast: the end, the agents still to come, their share of the week, and the two lines of the log it rests on.
import type { EngineInterface } from 'claude-code'
import { expect, test } from 'claude-code/testing'
import { dearestRate, forecastOf, pointsForEach, type Stand, toCome } from '../mod/core/forecast.ts'
import type { Helper, LogLine, Plan, PlannedItem, Session, SessionStage, Stage, Work } from '../mod/core/records.ts'
import { timeAt } from '../mod/core/time.ts'
import type { JsonObject } from '../mod/core/types.ts'
import { makeScope } from '../mod/events/session.ts'
import { noteWeek } from '../mod/io/week-log.ts'
import { answerCall } from '../mod/ops/do.ts'
import { makeRegistry } from '../mod/ops/registry.ts'
import { estimateTexts } from '../mod/text/estimate.ts'
import { callOf, data, held, makeCaller, me, recorded, run } from './caller.ts'

const now = Date.UTC(2026, 0, 2, 12)
/** The moment so many minutes from now. */
const at = (minutes: number): string => timeAt(now + minutes * 60_000)
const resetsAt = '2026-01-05T00:00:00.000Z'

const item = (id: string, given: Partial<PlannedItem> = {}): PlannedItem => ({
  ...{ id, title: id, paths: [`src/${id}.ts`], requirements: [], premises: [] },
  ...given,
})
const agent = (on: string | null, job: string, given: Partial<Helper> = {}): Helper => ({
  ...{ name: `${on ?? 'S0'}-${job}`, session: 'shop-2', state: 'reported', report: 'a.md', item: on, job },
  ...given,
})
const running = { state: 'running', report: null } as const
const line = (kind: string, fields: JsonObject, session = 'shop-2'): LogLine => ({
  ...{ at: at(0), kind, session, conversation: me },
  ...fields,
})
/** The line of the week at a session's start or end. */
const reading = (session: string, when: string, percent: number, agents: number, reset = resetsAt) =>
  line('usage', { when, percent, agents, resetsAt: reset, stop: 80, at: at(-90) }, session)
const week = (session: string, from: number, to: number, agents: number, reset = resetsAt) => [
  reading(session, 'start', from, 0),
  reading(session, 'end', to, agents, reset),
]
/** An agent with the line of its first report, `minutes` after it went out. */
const measured = (name: string, job: string, minutes: number, given: Partial<Helper> = {}) => ({
  helper: agent('S1', job, { name, dispatchedAt: at(-300), ...given }),
  line: line('reported', { at: at(-300 + minutes), agent: name, round: 1 }),
})

interface Given {
  readonly kind?: Work['kind']
  readonly plan?: Partial<Plan>
  readonly way?: Session['way']
  readonly end?: string | null
  readonly stoppedAt?: string | null
  readonly helpers?: readonly Helper[]
  readonly lines?: readonly LogLine[]
  /** What the one open entry of the ledger waits for: the message that sends a writer back. */
  readonly waitsFor?: string
  /** The week as Claude Code gives it, or `none` for an account without a weekly window. */
  readonly percent?: number | 'none'
}

const back = (trigger: string) => ({
  ...{ id: 'L-1', at: at(0), event: 'open', kind: 'message', text: 'Send it back.', holder: 'coordinator' },
  ...{ trigger, agent: 'S1-BUILD' },
})

/** A folder in whose second session this conversation works. */
function shop(given: Given) {
  const { kind = 'build', plan = {}, way = 'normal', end = null, stoppedAt = null, helpers = [], lines = [], percent, waitsFor } = given
  const [first] = recorded.sessions
  const work = {
    ...recorded,
    kind,
    sessions: [
      { ...first, end: at(-600) },
      { ...first, number: 2, name: 'shop-2', branch: 'shop-2', way, end, stoppedAt },
    ],
  }
  const engine = makeCaller({
    now,
    files: {
      [held]: JSON.stringify({ conversation: me, title: null, work: 'shop' }),
      [`${data}/shop/work.json`]: JSON.stringify(work),
      [`${data}/shop/plan.json`]: JSON.stringify({ format: 1, sessions: [], ...plan }),
      ...Object.fromEntries(helpers.map((one) => [`${data}/shop/agents/${one.name}.json`, JSON.stringify(one)])),
      ...(lines.length === 0
        ? {}
        : { [`${data}/shop/log/0001.jsonl`]: `${lines.map((one) => JSON.stringify(one)).join('\n')}\n` }),
      ...(waitsFor === undefined ? {} : { [`${data}/shop/ledger/0001.jsonl`]: `${JSON.stringify(back(waitsFor))}\n` }),
    },
  })
  const week = { percent }
  const usage = () =>
    Promise.resolve({
      rateLimits:
        typeof week.percent === 'number' ? [{ kind: 'seven_day', percentUsed: week.percent, resetsAt }] : [],
      ...(week.percent === undefined ? {} : { promptCache: {} }),
    })
  const own = { agent: { list: () => Promise.resolve([]) }, session: { ...engine.$.session, usage } }
  const $ = { ...engine.$, ...own } as unknown as EngineInterface
  return {
    ...engine,
    $,
    week,
    estimate: (input: JsonObject = {}) =>
      answerCall($, makeRegistry($), callOf('estimate', 'coordinator', input), { ...run }),
  }
}

const stageOf = (stage: Stage, on: string): SessionStage => ({
  ...{ stage, number: 1, item: on, commit: null, base: null, tree: null, readers: [] },
})

// The end

/** Five items with two edges, and a sixth that was given up. */
const five: Plan = {
  format: 1,
  sessions: [],
  items: [
    item('S1', { landed: '0a1b2c3' }),
    item('S2'),
    item('S3', { after: ['S1', 'S6'] }),
    item('S4', { after: ['S2'] }),
    item('S5'),
    item('S6', { dropped: 'Nobody needs it.' }),
  ],
}
const built = measured('S1-BUILD', 'build', 20)
const measures = [
  built,
  // An earlier session counts only for a job that none of this one has reported on.
  measured('OLD-BUILD', 'build', 60, { session: 'shop-1', item: 'S9' }),
  ...Object.entries({
    'review-code': 10,
    'review-words': 5,
    'review-proof': 15,
    'review-intent': 25,
    exercise: 30,
  }).map(([job, minutes]) => measured(`OLD-${job}`, job, minutes, { session: 'shop-1', item: 'S9' })),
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
const planted = {
  plan: five,
  helpers: [...measures.map(({ helper }) => helper), ...atWork],
  // A repair measures nothing.
  lines: [...measures.map((one) => one.line), line('reported', { at: at(-20), agent: 'S1-BUILD', round: 2 })],
} satisfies Given
const unknownShare = { kind: 'share', points: null } as const
const ends = (minutes: number): string => estimateTexts.ends(at(minutes), minutes)
const answer = (...said: readonly string[]) => ({ exitCode: 0, text: said.join('\n\n') })

test('the end is the one the plan gives by hand, over the jobs that were measured', async () => {
  const build = ['build', 'build'] as const
  const reads = ['review-code', 'build', 'review-code', 'build', 'review-code', 'review-code'] as const
  const whole = ['review-intent', 'review-code', 'review-words', 'review-proof', 'exercise'] as const
  const landed = five.items?.map((one) => ({ ...one, landed: '0a1b2c3' })) ?? []
  const reported = measures.map(({ helper }) => helper)
  const over = { way: 'quick', plan: { items: landed }, helpers: reported } as const
  const repair = agent('S1', 'fix', { ...running, name: 'S1-FIX', dispatchedAt: at(-3) })
  const measuredRepair = measured('OLD-FIX', 'fix', 12, { session: 'shop-1', item: 'S9' })
  const words = measured('OLD-WORDS', 'review-words', 5, { session: 'shop-1', item: 'S9' })
  const readers = Array<string>(5).fill('review-code')
  const unread = measures.filter(({ helper }) => helper.job !== 'review-code')
  const cases: readonly (readonly [string, Given, readonly string[]])[] = [
    // S2 has 8 of its 20 minutes left, and S4 takes 20 behind it.
    ['quick', { way: 'quick' }, [ends(28), estimateTexts.toCome(build, unknownShare)]],
    // S2 8 and 10, S4 20 and 10, and at the end 30 for the longest of those who take the whole.
    ['thorough', { way: 'thorough' }, [ends(78), estimateTexts.toCome([...reads, ...whole], unknownShare)]],
    [
      'billed by use',
      { way: 'quick', percent: 'none' },
      [ends(28), estimateTexts.toCome(build, { kind: 'use', model: 'opus' })],
    ],
    ...[{ percent: 96 }, { stoppedAt: at(-5) }].map(
      (hold) =>
        [
          `held by ${JSON.stringify(hold)}`,
          { ...hold, way: 'quick' },
          [estimateTexts.held(28, 'stoppedAt' in hold), estimateTexts.toCome(build, unknownShare)],
        ] as const,
    ),
    [
      'a job nobody has measured',
      { lines: unread.map((one) => one.line) },
      [estimateTexts.ends(at(28), 28, readers), estimateTexts.toCome([...reads, 'review-code'], unknownShare)],
    ],
    ['no job measured', { lines: [] }, [estimateTexts.notMeasured(['review-code', 'build'])]],
    [
      "the same with a share measured, while the person's stop stands",
      { stoppedAt: at(-5), lines: [...unread.map((one) => one.line), ...week('shop-1', 10, 12, 4)], way: 'normal' },
      [
        estimateTexts.held(28, true, readers),
        estimateTexts.toCome([...reads, 'review-code'], { kind: 'share', points: 0.5 }),
      ],
    ],
    // The minutes of S2 are those of an agent at work, which no stop holds.
    [
      'only the agent at work measured, while the stop stands',
      { stoppedAt: at(-5), lines: unread.map((one) => one.line), plan: { items: five.items?.filter(({ id }) => id === 'S1' || id === 'S2') ?? [] } },
      [estimateTexts.noEndNow(true), estimateTexts.notMeasured(['review-code'])],
    ],
    // S5 is due now, and its reader and that of the whole take 10 each.
    [
      'one that is late',
      { plan: { items: five.items?.filter(({ id }) => id === 'S1' || id === 'S5') ?? [] } },
      [ends(20), estimateTexts.toCome(['review-code', 'review-code'], unknownShare)],
    ],
    [
      'a review',
      { ...over, kind: 'review', way: 'normal', plan: { items: [item('S1', { paths: [] }), item('S2', { paths: [] })] } },
      [ends(20), estimateTexts.toCome(['review-code', 'review-code', 'review-code'], unknownShare)],
    ],
    ['no item', { plan: {} }, [estimateTexts.noItem]],
    ['between two sessions', { end: at(0) }, [estimateTexts.noSession]],
    ['all done', over, [estimateTexts.nothingLeft]],
    // The level calls for no repair, and one waits all the same.
    ['a repair the week holds', { ...over, percent: 96, waitsFor: 'reset' }, [estimateTexts.held(null, false)]],
    ["a repair the person's stop holds", { ...over, stoppedAt: at(-5), waitsFor: 'go-on' }, [estimateTexts.held(null, true)]],
    [
      'the same with an agent at work',
      { ...over, percent: 96, waitsFor: 'reset', helpers: [...reported, repair, measuredRepair.helper], lines: [...planted.lines, measuredRepair.line] },
      [estimateTexts.held(null, false)],
    ],
    ['a repair nothing holds any more', { ...over, percent: 3, waitsFor: 'reset' }, [estimateTexts.nothingLeft]],
    // Every item landed and was read, and what was found is being repaired. The week lets that end.
    [
      'a repair at work',
      {
        ...over,
        percent: 96,
        helpers: [...reported, repair, measuredRepair.helper],
        lines: [...planted.lines, measuredRepair.line],
      },
      [ends(9), estimateTexts.lastOnes],
    ],
    [
      'a repair nobody has measured',
      { ...over, helpers: [...reported, repair] },
      [estimateTexts.notMeasured(['fix'])],
    ],
    // One reader stands for the other, and only the other was measured.
    [
      'a reader of the other kind',
      {
        plan: { items: [item('S1', { paths: ['docs/a.md'] })] },
        helpers: [built.helper, words.helper, agent('S1', 'review-code', { ...running, dispatchedAt: at(-1) })],
        lines: [built.line, words.line],
      },
      [estimateTexts.notMeasured(['review-code'])],
    ],
  ]
  for (const [name, given, said] of cases) {
    expect([name, await shop({ ...planted, ...given }).estimate()]).toEqual([name, answer(...said)])
  }
  const cut = shop(planted)
  cut.files.set(`${data}/shop/agents/CUT.json`, '{')
  expect((await cut.estimate()).exitCode).toBe(1)
})

test('the time says which agents it leaves out, promises no end then, and is not named once it is reached', () => {
  const rest = 'Repairs and the time between two agents are not in it.'
  const time = (minutes: number): string => at(minutes).slice(11, 16)
  expect(ends(1)).toBe(
    `The last agent of this session is done at about ${time(1)} on ${at(1).slice(0, 10)}, in 1 minute, by the measured minutes of each job. ${rest}`,
  )
  expect(ends(0)).toBe(`The last agent of this session is done any moment now, longer than measured. ${rest}`)
  expect(estimateTexts.ends(at(20), 20, ['review-words', 'exercise', 'exercise'])).toBe(
    `Without the one that reads the texts and the 2 that use the result, the agents of this session are done at about ${time(20)} on ` +
      `${at(20).slice(0, 10)}, in 20 minutes, by the measured minutes of each job. How long that takes is not measured yet, so the session may end later. ${rest}`,
  )
  expect(estimateTexts.held(20, true, ['review-words'])).toEndWith(
    'the agents still needed take 20 minutes without the one that reads the texts, whose time is not measured yet, repairs not counted.',
  )
})

test('an agent that reaches its measured minutes, or passes them, is done any moment now', async () => {
  for (const [since, minutes] of [
    [19, 1],
    [20, 0],
    [35, 0],
  ] as const) {
    const items = [item('S1', { landed: '0a1b2c3' }), item('S2')]
    const helpers = [built.helper, agent('S2', 'build', { ...running, dispatchedAt: at(-since) })]
    const { text } = await shop({ way: 'quick', plan: { items }, helpers, lines: [built.line] }).estimate()
    expect([since, text]).toEqual([since, [ends(minutes), estimateTexts.lastOnes].join('\n\n')])
  }
})

test('the agents to come are those of the level that have not gone out yet', () => {
  const jobsOf = (
    given: Partial<Plan>,
    helpers: readonly Helper[] = [],
    way: Session['way'] = 'normal',
    { name = 'shop-2', kind = 'build', stages = [], branch = 'shop-2' }: Partial<Pick<Session, 'name' | 'stages' | 'branch'> & Pick<Work, 'kind'>> = {},
  ) =>
    toCome({ kind, plan: { format: 1, sessions: [], ...given }, session: { name, way, branch, stages }, helpers })?.map(
      (one) => `${String(one.item)} ${one.job}`,
    ) ?? null
  const one = { items: [item('S1')] }
  const built = agent('S1', 'build')
  expect(jobsOf(one)).toEqual(['S1 build', 'S1 review-code'])
  expect(jobsOf(one, [agent('S1', 'build', running)])).toEqual(['S1 review-code'])
  // At a text one of the two readers stands for the other.
  expect(jobsOf(one, [built, agent('S1', 'review-words')])).toEqual([])
  expect(jobsOf(one, [], 'quick')).toEqual(['S1 build'])
  // A plan session that the person has build keeps its name.
  expect(jobsOf(one, [], 'normal', { name: 'shop-plan' })).toEqual(['S1 build', 'S1 review-code'])
  expect(jobsOf(one, [built], 'thorough')).toEqual(['S1 review-code', 'S1 review-proof', 'S1 exercise'])
  // The coordinator's own change is recorded before it is read.
  const landed = { items: [item('S1', { landed: '0a1b2c3' })] }
  expect(jobsOf(landed)).toEqual(['S1 review-code'])
  // One that was read before it landed counts as it stands once the level is raised, and one that was not is read then.
  expect(jobsOf(landed, [built])).toEqual(['S1 review-code'])
  expect(jobsOf(landed, [built, agent('S1', 'review-code')], 'thorough')).toEqual([])

  const requirement = { statement: 'It holds.', proof: 'a test' }
  const two = {
    items: [
      item('S1', { paths: ['docs/a.md'] }),
      item('S2'),
      item('S3', { stage: 'whole', paths: [] }),
      item('S4', { requirements: ['REQ-2'] }),
    ],
    requirements: [
      { ...requirement, id: 'REQ-2', source: 'sentence 1', session: 'shop-3' },
    ],
  }
  // The item of the stage holds the readers of the whole, and that of another session counts nothing.
  const inStage = { stages: [stageOf('whole', 'S3')] }
  expect(jobsOf(two, [], 'normal', inStage)).toEqual(['S1 build', 'S1 review-words', 'S2 build', 'S2 review-code', 'S3 review-code'])
  expect(jobsOf(two, [agent('S3', 'review-code')])).toHaveLength(4)
  expect(jobsOf(two, [agent('S3', 'review-words')], 'thorough', inStage)).toContain('S3 review-code')
  expect(jobsOf({ items: [item('S1', { paths: [] })] })).toEqual(['S1 research', 'null review-proof'])
  // Once its orders stand they are counted, each with whoever took it up. Four were foretold, and one item got two readers.
  const orders = ['S3-REVIEW-INTENT', 'S3-REVIEW-WORDS', 'S3-REVIEW-PROOF-2']
  const pairOf = { ...stageOf('slice', 'S2'), readers: ['S2-REVIEW-CODE', 'S2-REVIEW-CODE-2'] }
  const ordered = { stages: [pairOf, { ...stageOf('whole', 'S3'), readers: orders }] }
  const heir = agent('S3', 'review-intent', { name: 'S3-REVIEW-INTENT-2', succeeds: 'S3-REVIEW-INTENT' })
  const gone = agent('S3', 'review-intent', { name: 'S3-REVIEW-INTENT', state: 'stopped', report: null })
  const ofStages = (helpers: readonly Helper[]) => jobsOf(two, helpers, 'thorough', ordered)?.filter((one) => /^S[23] review/.test(one))
  const both = ['S2 review-code', 'S2 review-code']
  expect(jobsOf(two, [], 'thorough', inStage)?.filter((one) => one.startsWith('S3'))).toHaveLength(4)
  expect(ofStages([])).toEqual([...both, 'S3 review-intent', 'S3 review-words', 'S3 review-proof'])
  expect(ofStages([gone])).toEqual([...both, 'S3 review-intent', 'S3 review-words', 'S3 review-proof'])
  expect(ofStages([gone, heir])).toEqual([...both, 'S3 review-words', 'S3 review-proof'])
  // What a reader of `normal` read is read anew once the level is raised.
  const low = { stages: [{ ...stageOf('whole', 'S3'), readers: ['S3-REVIEW-CODE'] }] }
  const reader = agent('S3', 'review-code', { name: 'S3-REVIEW-CODE' })
  expect(jobsOf(two, [reader], 'thorough', low)?.filter((one) => one.startsWith('S3'))).toHaveLength(4)
  // The stage of an earlier session has an item of its own, and one that was given up lends the whole no reader.
  const later = {
    ...two,
    items: [item('S9', { stage: 'whole', paths: [] }), item('S8', { dropped: 'Nobody needs it.' }), ...two.items],
  }
  expect(jobsOf(later, [agent('S8', 'review-code')], 'normal', inStage)).toEqual(jobsOf(two, [], 'normal', inStage))

  // Whatever its job, an agent on an item without paths does that item.
  expect(jobsOf({ items: [item('S1', { paths: [] })] }, [agent('S1', 'measure')])).toEqual(['null review-proof'])
  const parts = { items: [item('S1', { paths: [] }), item('S2', { paths: [] })] }
  const review = { kind: 'review' } as const
  expect(jobsOf(parts, [], 'normal', review)).toEqual(['S1 review-code', 'S2 review-code', 'null review-code'])
  const read = [agent('S1', 'review-code'), agent('S2', 'review-code')]
  expect(jobsOf(parts, read, 'normal', review)).toEqual(['null review-code'])
  // `review` cut one of the parts anew, and what it cut is read in place of what the plan held.
  const cut = { items: [...parts.items, item('S3', { stage: 'slice' }), item('S4', { stage: 'slice' })] }
  expect(jobsOf(cut, [agent('S3', 'review-code')], 'normal', review)).toEqual(['S4 review-code', 'null review-code'])
  const begun = { items: cut.items.slice(0, -1) }
  expect(jobsOf(begun, [], 'normal', review)).toEqual(['S3 review-code', 'S2 review-code', 'null review-code'])
  // With no branch nothing is committed, so one reads the whole.
  const pair = { items: [item('S1'), item('S2')] }
  expect(jobsOf(pair, [], 'normal', { branch: null })).toEqual(['S1 build', 'S2 build', 'null review-proof'])
  // The plan foretold code, and only texts changed.
  expect(jobsOf(pair, [agent('S9', 'review-words')])).not.toContain('null review-code')
  const none = [item('S1', { dropped: 'No.' }), item('S4', { requirements: ['REQ-2'] })]
  // The person took over all that one item was to build, and its session still has the other.
  const taken = { ...requirement, id: 'REQ-3', source: 'sentence 1', session: 'shop-2', carried: { holder: 'person', ruling: 1 } }
  const beside = { items: [item('S1', { requirements: ['REQ-3'] }), item('S2')], requirements: [taken] }
  expect(jobsOf(beside)).toEqual(['S2 build', 'S2 review-code'])
  // With nothing else to do nobody is called for, which is not the same as a session without an item.
  expect(jobsOf({ ...beside, items: [item('S1', { requirements: ['REQ-3'] })] })).toEqual([])
  expect(jobsOf({ ...two, items: none })).toBeNull()
})

test('at thorough each flow through several items counts a reader and a runner, and an item of the high tier two and one', () => {
  const flows = [['A', 'C'], ['A', 'C'], ['A', 'B', 'E'], ['B', 'E'], ['B', 'E'], ['D'], []]
  const items = flows.map((own, index) => item(`S${String(index + 1)}`, { flows: own }))
  const jobsOf = (given: readonly PlannedItem[], helpers: readonly Helper[] = []) => {
    // A fix was used again on its own item behind them.
    const stages = [stageOf('whole', 'S8'), stageOf('exercise', 'S9'), stageOf('exercise', 'S1')]
    const session = { name: 'shop-2', way: 'thorough', branch: 'shop-2', stages } as const
    return toCome({ kind: 'build', plan: { format: 1, sessions: [], items: given }, session, helpers })?.map(
      (one) => `${String(one.item)} ${one.job}`,
    )
  }
  const readers = ['review-intent', 'review-intent', 'review-intent', 'review-code', 'review-words', 'review-proof']
  const whole = [...readers.map((job) => `S8 ${job}`), ...Array<string>(3).fill('S9 exercise')]
  expect(jobsOf(items)).toEqual([...items.flatMap(({ id }) => [`${id} build`, `${id} review-code`]), ...whole])
  // One that has read fills one place.
  expect(jobsOf(items, [agent('S8', 'review-intent')])?.filter((one) => one === 'S8 review-intent')).toHaveLength(2)
  const high = [item('S1', { tier: 'high' }), item('S2')]
  const own = ['S1 build', 'S1 review-code', 'S1 review-code', 'S1 exercise']
  expect(jobsOf(high)?.slice(0, own.length)).toEqual(own)
})

test('a plan session calls for the readers its page names, whichever item they go out from', () => {
  const document = (id: string, path: string) => item(id, { paths: [`/data/shop/${path}`] })
  const items = [
    document('S1', 'design/inventory.md'),
    document('S2', 'design/directions.md'),
    document('S3', 'design/design.md'),
    document('S4', 'design/requirements.md'),
    document('S5', 'specs/shop-1.md'),
    item('S6', { paths: [] }),
  ]
  const written = items.map(({ id }) => agent(id, id === 'S6' ? 'research' : 'build'))
  const standOf = (way: Session['way'], helpers: readonly Helper[]): Stand => ({
    kind: 'plan',
    plan: { format: 1, sessions: [], items: [...items, item('S7', { paths: [] })] },
    session: { name: 'shop-plan', way, branch: null },
    helpers: helpers.map((one) => ({ ...one, session: 'shop-plan' })),
  })
  const jobsOf = (way: Session['way'], helpers: readonly Helper[]) =>
    toCome(standOf(way, helpers))?.map((one) => `${String(one.item)} ${one.job}`)
  const own = agent('S7', 'read-plan')
  expect(jobsOf('quick', written)).toEqual(['S7 research'])
  expect(jobsOf('normal', written)).toEqual(['S3 read-plan', 'S5 read-plan', 'S7 research'])
  // The design was read from an item of the reader's own.
  expect(jobsOf('normal', [...written, own])).toEqual(['S5 read-plan'])
  // At work it fills the place of its own item too, and is one agent all the same.
  const atWork = forecastOf(standOf('normal', [...written, { ...own, ...running }]), new Map([['build', 20]]), now)
  expect(atWork?.unmeasured).toEqual(['read-plan', 'read-plan'])
  expect(jobsOf('normal', [...written, agent('S5', 'read-plan')])).toEqual(['S3 read-plan', 'S7 research'])
  // One of the directions, two of the design and two of it once it is final; the study filled the inventory's place.
  const five = Array.from({ length: 5 }, () => 'S3 read-plan')
  expect(jobsOf('thorough', written)).toEqual([...five, 'S5 read-plan', 'S7 research'])
  expect(jobsOf('thorough', written.slice(0, -1))?.[0]).toBe('S1 research')
  const two = ['A', 'B'].map((name) => agent('S3', 'read-plan', { name }))
  expect(jobsOf('thorough', [...written, agent('S2', 'read-plan'), ...two])).toEqual([
    ...['S3 read-plan', 'S3 read-plan', 'S5 read-plan', 'S7 research'],
  ])
})

// The week

test("a session's start and end leave one line each, and the next forecast takes their points for each agent", async () => {
  const session = (name: string, state: 'planned' | 'dropped' = 'planned') => ({
    ...{ number: 1, name, state, specification: null, preconditions: [] },
  })
  const plan = { sessions: [session('shop-3'), session('shop-4'), session('shop-5', 'dropped')] }
  const one = shop({ plan, percent: 10 })
  const scope = await makeScope(one.$, run)
  const write = (path: string, value: object) => one.files.set(`${data}/shop/${path}`, JSON.stringify(value))
  const start = () => noteWeek(one.$, scope, 'start')
  const end = () => noteWeek(one.$, scope, 'end')
  one.week.percent = undefined
  await start()
  expect(one.files.has(`${data}/shop/log/0001.jsonl`)).toBe(false)
  one.week.percent = 10
  await start()
  for (const name of ['A', 'B', 'C', 'D']) write(`agents/${name}.json`, agent('S1', 'build', { name }))
  write('agents/OLD.json', agent('S1', 'build', { name: 'OLD', session: 'shop-1' }))
  one.week.percent = 12
  // Another conversation goes on with the session.
  await start()
  const work = JSON.parse(one.files.get(`${data}/shop/work.json`) ?? '') as typeof recorded
  write('work.json', { ...work, sessions: work.sessions.map((each) => ({ ...each, end: at(0) })) })
  // The person ruled for this session alone, which has its end by now.
  const ruling = { number: 1, at: at(0), session: 'shop-2', question: null, options: [], answer: 'To 95.' }
  one.files.set(
    `${data}/shop/rulings.jsonl`,
    `${JSON.stringify({ ...ruling, reach: 'session', source: 'chat', sets: { usageStopPercent: 95 } })}\n`,
  )
  await end()
  one.week.percent = 40
  await end()
  const lines = (one.files.get(`${data}/shop/log/0001.jsonl`) ?? '').trim().split('\n')
  expect(lines.map((text) => JSON.parse(text) as unknown)).toMatchObject([
    { kind: 'usage', session: 'shop-2', when: 'start', percent: 10, resetsAt, agents: 0 },
    { kind: 'usage', session: 'shop-2', when: 'end', percent: 12, resetsAt, agents: 4, stop: 95 },
  ])

  const agents = [
    { session: 'shop-3', count: 6 },
    { session: 'shop-4', count: 9 },
  ]
  const share = { kind: 'share', points: 0.5 } as const
  expect(estimateTexts.expected(agents, share)).toBe(
    '- shop-3: 6 agents, about 3 % of the week\n- shop-4: 9 agents, about 4.5 % of the week',
  )
  expect(await one.estimate({ agents })).toEqual(answer(estimateTexts.expected(agents, share)))
  expect(await shop({ plan }).estimate({ agents })).toEqual(answer(estimateTexts.expected(agents, unknownShare)))
  for (const wrong of [{ session: 'shop-3', count: -1 }, { session: 'shop-3', count: 0.5 }]) {
    expect((await one.estimate({ agents: [wrong] })).exitCode).toBe(2)
  }
  for (const name of ['shop-5', 'shop-9']) {
    const { exitCode, text } = await one.estimate({ agents: [{ session: name, count: 1 }] })
    expect(exitCode).toBe(1)
    expect(text).toContain(estimateTexts.unknownSession([name], ['shop-3', 'shop-4']))
  }
})

test('the points for each agent come from two readings of one week, and the dearest rate from every session', () => {
  const good = week('shop-1', 10, 12, 4)
  for (const later of [
    week('shop-2', 97, 3, 4, '2026-01-12T00:00:00.000Z'),
    // The new week has passed the old one's share.
    week('shop-2', 10, 30, 4, '2026-01-12T00:00:00.000Z'),
    week('shop-2', 12, 20, 0),
    week('shop-2', 12, 12, 4),
    [reading('shop-2', 'start', 12, 0)],
    // Its start was read only once all of them had gone out.
    [reading('shop-2', 'start', 12, 4), reading('shop-2', 'end', 20, 4)],
  ]) {
    expect([later, pointsForEach([...good, ...later]), pointsForEach(later)]).toEqual([later, 0.5, null])
  }

  const share = (percent: number) => ({ percent, resetsAt })
  const sent = (count: number, given: Partial<Helper> = {}) =>
    Array.from({ length: count }, (_none, index) =>
      agent('S1', 'build', { name: `A${String(index)}`, session: 'shop-3', dispatchedAt: at(-60), ...given }),
    )
  const earlier = [...week('shop-1', 0, 32, 100), ...week('shop-2', 32, 49, 100)]
  const third = reading('shop-3', 'start', 50, 0)
  expect(dearestRate([...earlier, third], sent(100), 'shop-3', share(63))).toBe(0.32)
  expect(dearestRate([...earlier, third], sent(10), 'shop-3', share(63))).toBe(1.3)
  expect(dearestRate([third], sent(3, running), 'shop-3', share(51))).toBeNull()
  // One that went out before the line was written has used a part before it.
  expect(dearestRate([third], sent(3, { dispatchedAt: at(-100) }), 'shop-3', share(51))).toBeNull()
  expect(dearestRate([third], sent(3), 'shop-3', null)).toBeNull()
})
