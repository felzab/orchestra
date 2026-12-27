// The forecast: the end, the agents still to come, their share of the week, and the two lines of the log it rests on.
import type { EngineInterface } from 'claude-code'
import { expect, test } from 'claude-code/testing'
import { dearestRate, forecastOf, pointsForEach, type Stand, toCome } from '../mod/core/forecast.ts'
import { planReaders } from '../mod/core/readers.ts'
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
  const { kind = 'build', plan = {}, way = 'simple', end = null, stoppedAt = null, helpers = [], lines = [], percent, waitsFor } = given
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

const unknownShare = { kind: 'share', points: null } as const
const answer = (...said: readonly string[]) => ({ exitCode: 0, text: said.join('\n\n') })

test('the agents to come are those of the level that have not gone out yet', () => {
  const jobsOf = (
    given: Partial<Plan>,
    helpers: readonly Helper[] = [],
    way: Session['way'] = 'simple',
    { name = 'shop-2', kind = 'build', stages = [], branch = 'shop-2' }: Partial<Pick<Session, 'name' | 'stages' | 'branch'> & Pick<Work, 'kind'>> = {},
  ) =>
    toCome({ kind, plan: { format: 1, sessions: [], ...given }, session: { name, way, branch, stages }, helpers })?.map(
      (one) => `${String(one.item)} ${one.job}`,
    ) ?? null
  const one = { items: [item('S1')] }
  const built = agent('S1', 'build')
  expect(jobsOf(one)).toEqual(['S1 build', 'S1 review-proof'])
  expect(jobsOf(one, [agent('S1', 'build', running)])).toEqual(['S1 review-proof'])
  // At a text one of the two readers stands for the other.
  expect(jobsOf(one, [built, agent('S1', 'review-words')])).toEqual([])
  expect(jobsOf(one, [], 'quick')).toEqual(['S1 build'])
  // A plan session that the person has build keeps its name.
  expect(jobsOf(one, [], 'simple', { name: 'shop-plan' })).toEqual(['S1 build', 'S1 review-proof'])
  expect(jobsOf(one, [built], 'thorough')).toEqual(['S1 review-proof', 'S1 review-proof'])
  // Whoever read it before the update stands for one of the two.
  expect(jobsOf(one, [built, agent('S1', 'review-code')], 'thorough')).toEqual(['S1 review-proof'])
  // The coordinator's own change is recorded before it is read.
  const landed = { items: [item('S1', { landed: '0a1b2c3' })] }
  expect(jobsOf(landed)).toEqual(['S1 review-proof'])
  // One that was read before it landed counts as it stands once the level is raised, and one that was not is read then.
  expect(jobsOf(landed, [built])).toEqual(['S1 review-proof'])
  expect(jobsOf(landed, [built, agent('S1', 'review-code')], 'thorough')).toEqual([])

  const requirement = { statement: 'It holds.', proof: 'a test', kind: 'test' as const }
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
  expect(jobsOf(two, [], 'simple', inStage)).toEqual(['S1 build', 'S1 review-words', 'S2 build', 'S2 review-code', 'S3 review-code', 'null exercise'])
  expect(jobsOf(two, [agent('S3', 'review-code')])).toHaveLength(5)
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
  // What a reader of `simple` read is read anew once the level is raised.
  const low = { stages: [{ ...stageOf('whole', 'S3'), readers: ['S3-REVIEW-CODE'] }] }
  const reader = agent('S3', 'review-code', { name: 'S3-REVIEW-CODE' })
  expect(jobsOf(two, [reader], 'thorough', low)?.filter((one) => one.startsWith('S3'))).toHaveLength(4)
  // The stage of an earlier session has an item of its own, and one that was given up lends the whole no reader.
  const later = {
    ...two,
    items: [item('S9', { stage: 'whole', paths: [] }), item('S8', { dropped: 'Nobody needs it.' }), ...two.items],
  }
  expect(jobsOf(later, [agent('S8', 'review-code')], 'simple', inStage)).toEqual(jobsOf(two, [], 'simple', inStage))

  // Whatever its job, an agent on an item without paths does that item.
  expect(jobsOf({ items: [item('S1', { paths: [] })] }, [agent('S1', 'measure')])).toEqual(['null review-proof'])
  const parts = { items: [item('S1', { paths: [] }), item('S2', { paths: [] })] }
  const review = { kind: 'review' } as const
  expect(jobsOf(parts, [], 'simple', review)).toEqual(['S1 review-code', 'S2 review-code', 'null review-code'])
  const read = [agent('S1', 'review-code'), agent('S2', 'review-code')]
  expect(jobsOf(parts, read, 'simple', review)).toEqual(['null review-code'])
  // `review` cut one of the parts anew, and what it cut is read in place of what the plan held.
  const cut = { items: [...parts.items, item('S3', { stage: 'slice' }), item('S4', { stage: 'slice' })] }
  expect(jobsOf(cut, [agent('S3', 'review-code')], 'simple', review)).toEqual(['S4 review-code', 'null review-code'])
  const begun = { items: cut.items.slice(0, -1) }
  expect(jobsOf(begun, [], 'simple', review)).toEqual(['S3 review-code', 'S2 review-code', 'null review-code'])
  // With no branch nothing is committed, so one reads the whole, and one uses it.
  const pair = { items: [item('S1'), item('S2')] }
  expect(jobsOf(pair, [], 'simple', { branch: null })).toEqual(['S1 build', 'S2 build', 'null review-proof', 'null exercise'])
  // The plan foretold code, and only texts changed.
  expect(jobsOf(pair, [agent('S9', 'review-words')])).not.toContain('null review-code')
  const none = [item('S1', { dropped: 'No.' }), item('S4', { requirements: ['REQ-2'] })]
  // The person took over all that one item was to build, and its session still has the other.
  const taken = { ...requirement, id: 'REQ-3', source: 'sentence 1', session: 'shop-2', carried: { holder: 'person', ruling: 1 } }
  const beside = { items: [item('S1', { requirements: ['REQ-3'] }), item('S2')], requirements: [taken] }
  expect(jobsOf(beside)).toEqual(['S2 build', 'S2 review-proof'])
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

test('a plan of eleven parts is counted in pieces and one of ten as before, and once its orders stand they are counted', () => {
  const planOf = (count: number) => Array.from({ length: count }, (_, index) => item(`S${String(index + 1)}`, { landed: 'a1b2c3d' }))
  const wholeOf = (items: readonly PlannedItem[], stages: readonly SessionStage[] = []) =>
    toCome({
      ...{ kind: 'build', plan: { format: 1, sessions: [], items: [...items, item('S90', { stage: 'whole', paths: [] })] }, helpers: [] },
      session: { name: 'shop-2', way: 'thorough', branch: 'shop-2', stages },
    })?.flatMap((one) => (/^review-(?:intent|proof|words|code)$/.test(one.job) && (one.item === null || one.item === 'S90') ? [one.job] : []))
  expect(wholeOf(planOf(10))).toEqual(['review-intent', 'review-code', 'review-words', 'review-proof'])
  const proofs = (count: number) => [...Array<string>(count).fill('review-proof'), 'review-intent']
  // Two pieces, and beside them those who read where they meet, the records and a path.
  expect(wholeOf(planOf(11))).toEqual(proofs(5))

  // Built, its files hold more than was counted, and the orders `review` writes for them count.
  const built = planOf(11)
  const pathsOf = new Map(built.map(({ id, paths }) => [id, paths]))
  const changed = built.flatMap(({ paths }) => paths)
  const read = { items: built, item: null, changed, pathsOf, linesOf: new Map(changed.map((path) => [path, 1500])), changedLines: 16_500 }
  const orders = planReaders({
    ...{ ...read, stage: 'whole', way: 'thorough', kind: 'build', outside: [], left: [] },
    ...{ isHighByPath: false, isInCommit: true, hasRemote: true, isOnePart: false },
  })
  const names = orders.map(({ job }, index) => `S90-${job.toUpperCase()}${index === 0 ? '' : `-${String(index + 1)}`}`)
  expect(orders.map(({ job }) => job)).toEqual(proofs(6))
  expect(wholeOf(built, [{ ...stageOf('whole', 'S90'), readers: names }])).toEqual(proofs(6))
})

test('a later round counts half of what a first one takes', () => {
  const plan = { format: 1, sessions: [], items: [item('S1')] } as const
  const left = (rounds: number) =>
    forecastOf(
      { kind: 'build', plan, session: { name: 'shop-2', way: 'quick', branch: 'shop-2', stages: [] }, helpers: [agent('S1', 'build', { ...running, rounds, dispatchedAt: at(-1) })] },
      new Map([['build', 10]]),
      now,
    )?.minutes
  expect([left(1), left(2)]).toEqual([9, 4])
})

test('parts that wait for nothing are no sooner done than the agents that run at once can do them', () => {
  const items = Array.from({ length: 40 }, (_none, index) => item(`S${String(index + 1)}`))
  const session = { name: 'shop-2', way: 'simple', branch: 'shop-2', stages: [] } as const
  const minutes = new Map([['build', 40], ['review-code', 15]])
  // Each part takes 55 and what follows its reading 27.5, and so does what comes behind them for 15, whose user nobody has
  // measured: it counts as the mean of the others.
  const left = (atOnce?: number) => forecastOf({ kind: 'build', plan: { format: 1, sessions: [], items }, session, helpers: [] }, minutes, now, atOnce)?.minutes
  expect([left(20), left()]).toEqual([165 + 61.25, 82.5 + 61.25])
})

test('a repair, the second look at it and at thorough the second try are counted until each has been', () => {
  const minutes = new Map([['build', 20], ['review-code', 10], ['review-proof', 10], ['exercise', 30]])
  const built = agent('S1', 'build')
  const read = agent('S1', 'review-code')
  const now0 = { dispatchedAt: at(0) }
  const again = { ...running, ...now0, rounds: 2 }
  const of = (helpers: readonly Helper[], given: Partial<Stand> = {}) =>
    forecastOf(
      { kind: 'build', plan: { format: 1, sessions: [], items: [item('S1')] }, session: { name: 'shop-2', way: 'simple', branch: 'shop-2', stages: [] }, helpers, ...given },
      minutes,
      now,
    )
  const open = { hasFindings: true }
  // A repair takes half of a build and a second look half of a reading, the later rounds of the same agents.
  const parts: readonly (readonly [string, ReturnType<typeof of>, object])[] = [
    ['read now', of([built, { ...read, ...running, ...now0 }]), { minutes: 10 + 10 + 5, toCome: [], isRepairLeft: false }],
    ['read with nothing found', of([built, read]), { minutes: 0, isDone: true, isRepairLeft: false }],
    ['read with something found', of([built, read], open), { minutes: 10 + 5, isDone: false, isRepairLeft: true }],
    ['mended now', of([{ ...built, ...again }, read], open), { minutes: 10 + 5, isDone: false, isRepairLeft: false }],
    ['looked at again', of([{ ...built, rounds: 2 }, { ...read, ...again }], open), { minutes: 5 }],
    ['looked at twice', of([{ ...built, rounds: 2 }, { ...read, rounds: 2 }], open), { minutes: 0, isDone: true }],
  ]
  for (const [name, found, wanted] of parts) expect([name, found]).toMatchObject([name, wanted])

  // Two parts were read and landed, and the whole was read and tried out.
  const items = [item('S1', { landed: '0a1b2c3' }), item('S2', { landed: '0a1b2c3' }), item('W', { stage: 'whole', paths: [] }), item('U', { stage: 'exercise', paths: [] })]
  const stages = [{ ...stageOf('whole', 'W'), readers: ['W-REVIEW-INTENT'] }, { ...stageOf('exercise', 'U'), readers: ['U-EXERCISE'] }]
  const landed = ['S1', 'S2'].flatMap((id) => [agent(id, 'build'), agent(id, 'review-code')])
  const reader = agent('W', 'review-intent', { name: 'W-REVIEW-INTENT', dispatchedAt: at(-60) })
  const user = agent('U', 'exercise', { name: 'U-EXERCISE', dispatchedAt: at(-60) })
  const fix = agent('S1', 'fix', { dispatchedAt: at(-20) })
  const whole = (helpers: readonly Helper[], more: readonly SessionStage[] = [], given = open) =>
    of([...landed, ...helpers], {
      ...{ plan: { format: 1, sessions: [], items }, ...given },
      session: { name: 'shop-2', way: 'thorough', branch: 'shop-2', stages: [...stages, ...more] },
    })
  // The longest of those who look again is the one who tried it out.
  const looked = { ...reader, rounds: 2, dispatchedAt: at(-10) }
  const wholes: readonly (readonly [string, ReturnType<typeof of>, object])[] = [
    ['something found', whole([reader, user]), { minutes: 10 + 15 + 30, toCome: ['exercise'], isDone: false, isRepairLeft: true }],
    ['mended now', whole([reader, user, { ...fix, ...running, ...now0 }]), { minutes: 10 + 15 + 30, toCome: ['exercise'] }],
    ['mended', whole([reader, user, fix]), { minutes: 15 + 30, toCome: ['exercise'], isRepairLeft: true }],
    ['a repair that failed', whole([reader, user, { ...fix, state: 'failed', report: null }]), { minutes: 10 + 15 + 30, isRepairLeft: true }],
    ['looked at again', whole([looked, user, fix]), { minutes: 30, toCome: ['exercise'] }],
    ['ordered to be tried again', whole([looked, user, fix], [stageOf('exercise', 'S1')]), { minutes: 0, isDone: true }],
    // What is open on one part says nothing of what the whole will bring.
    ['tried out now', whole([reader, { ...user, ...running, ...now0 }]), { toCome: [], isRepairLeft: false }],
    ['nothing found', whole([reader, user], [], { hasFindings: false }), { minutes: 0, toCome: [], isDone: true }],
  ]
  for (const [name, found, wanted] of wholes) expect([name, found]).toMatchObject([name, wanted])
})

test('a job nobody measured goes by similar ones, a build by none, and each is named', () => {
  const stand = { kind: 'build', plan: { format: 1, sessions: [], items: [item('S1')] }, session: { name: 'shop-2', way: 'thorough', branch: 'shop-2', stages: [] } } as const
  const of = (...measured: readonly (readonly [string, number])[]) => {
    const found = forecastOf({ ...stand, helpers: [agent('S1', 'build'), agent('S1', 'review-proof', { ...running, dispatchedAt: at(0) })] }, new Map(measured), now)
    return found === null ? null : { minutes: found.minutes, guessed: found.guessed, unmeasured: found.unmeasured }
  }
  // One of its two readers is at work and the other to come, each for as long as a job of their type that was measured. A
  // repair and the second look follow.
  expect(of(['build', 20], ['exercise', 30], ['review-code', 8])).toEqual({ minutes: 30 + 10 + 15, guessed: ['review-proof', 'review-proof'], unmeasured: [] })
  // With no such agent measured either, the mean of all is the best there is.
  expect(of(['build', 20], ['review-code', 10])).toEqual({ minutes: 15 + 10 + 7.5, guessed: ['review-proof', 'review-proof'], unmeasured: [] })
  expect(of()).toEqual({ minutes: null, guessed: [], unmeasured: ['review-proof', 'review-proof'] })
  const unbuilt = forecastOf({ ...stand, helpers: [] }, new Map([['review-code', 10]]), now)
  expect(unbuilt).toMatchObject({ unmeasured: ['build'], guessed: ['review-proof', 'review-proof'] })
})

test('the last session of a work read at thorough counts the run of the earlier proofs and the two last readers', async () => {
  const session = { name: 'shop-2', way: 'thorough', branch: 'shop-2', stages: [stageOf('whole', 'S3')] } as const
  const items = [item('S1', { landed: '0a1b2c3' }), item('S2', { landed: '0a1b2c3' }), item('S3', { stage: 'whole', paths: [] }), item('S4', { stage: 'final', paths: [] }), item('S5', { stage: 'final', paths: [] })]
  const stand = (helpers: readonly Helper[], final: Stand['final'], stages: readonly SessionStage[] = []): Stand => ({
    ...{ kind: 'build', plan: { format: 1, sessions: [], items }, helpers, final },
    session: { ...session, stages: [...session.stages, ...stages] },
  })
  const last = (...given: Parameters<typeof stand>): readonly string[] => {
    const all = toCome(stand(...given)) ?? []
    return all.slice(toCome(stand(given[0], null))?.length).map(({ job }) => job)
  }
  const both = ['review-intent', 'review-intent']
  const proof = agent('S4', 'proof')
  expect([last([], { hasProofs: true }), last([], { hasProofs: false }), last([proof], { hasProofs: true })]).toEqual([['proof', ...both], both, both])
  // Once they are ordered, each place is that of the one who took it, and none of them stands in for a reader of the whole.
  const ordered = [{ ...stageOf('final', 'S5'), readers: ['S5-REVIEW-INTENT', 'S5-REVIEW-INTENT-2'] }]
  const one = agent('S5', 'review-intent', { name: 'S5-REVIEW-INTENT' })
  expect(last([proof, one], { hasProofs: true }, ordered)).toEqual(['review-intent'])
  const jobsAt = (helpers: readonly Helper[]) => toCome(stand(helpers, null))?.map(({ job }) => job)
  expect(jobsAt([one])).toEqual(jobsAt([]))
  // The run of the proofs comes before the two, beside the readers of the whole, of whom the longest takes 40.
  const minutes = new Map([['proof', 30], ['review-intent', 20], ['review-code', 10], ['exercise', 40]])
  const until = (final: Stand['final']) => forecastOf(stand([], final), minutes, now)?.minutes ?? 0
  expect(until({ hasProofs: true }) - until(null)).toBe(30 + 20 - 40)

  // Whether they come is settled by the levels of the sessions, and the answer names them.
  const requirement = { id: 'REQ-1', statement: 'It holds.', source: 'sentence 1', proof: 'pnpm test', kind: 'test', session: 'shop-1' } as const
  const next = { number: 3, name: 'shop-3', state: 'planned', specification: null, preconditions: [] } as const
  const isNamed = async (sessions: Plan['sessions']): Promise<boolean> =>
    (await shop({ way: 'thorough', plan: { items: [item('S1')], requirements: [requirement], sessions }, lines: week('shop-1', 10, 12, 4), percent: 12 }).estimate()).text.includes('1 that runs the proofs')
  expect([await isNamed([]), await isNamed([next])]).toEqual([true, false])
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
  expect(jobsOf('simple', written)).toEqual(['S3 read-plan', 'S5 read-plan', 'S7 research'])
  // The design was read from an item of the reader's own.
  expect(jobsOf('simple', [...written, own])).toEqual(['S5 read-plan'])
  // At work it fills the place of its own item too, and is one agent all the same.
  const atWork = forecastOf(standOf('simple', [...written, { ...own, ...running }]), new Map([['build', 20]]), now)
  expect(atWork?.guessed).toEqual(['read-plan', 'read-plan'])
  expect(jobsOf('simple', [...written, agent('S5', 'read-plan')])).toEqual(['S3 read-plan', 'S7 research'])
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
  // Where a share is named, each form ends with whose use it is, and else neither says it.
  const whose =
    'This is measured on the whole account: where Claude was used for anything else meanwhile, that is in it, and the agents alone take less.'
  expect(estimateTexts.expected(agents, share)).toBe(
    `- shop-3: 6 agents, about 3 % of the week\n- shop-4: 9 agents, about 4.5 % of the week\n${whose}`,
  )
  expect(estimateTexts.toCome(['build'], share)).toEndWith(` % of the week so far, as measured. ${whose}`)
  for (const paid of [unknownShare, { kind: 'use', model: 'opus' }] as const) {
    expect([estimateTexts.expected(agents, paid), estimateTexts.toCome(['build'], paid)].join().includes(whose)).toBe(false)
  }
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
    // Read in whole percents, this can stand for nearly nothing.
    week('shop-2', 12, 13, 2),
    [reading('shop-2', 'start', 12, 0)],
    // Its start was read only once all of them had gone out.
    [reading('shop-2', 'start', 12, 4), reading('shop-2', 'end', 20, 4)],
  ]) {
    expect([later, pointsForEach([...good, ...later]), pointsForEach(later)]).toEqual([later, 0.5, null])
  }

  // The conversation built it, and one agent checked it.
  for (const [from, to] of [[8, 10], [9, 11]] as const) {
    const checked = [...week('till-1', from, to, 1), line('reported', { agent: 'CHECK', round: 1 }, 'till-1')]
    expect([pointsForEach(checked), pointsForEach([...good, ...checked]), dearestRate(checked, [], 'shop-3', null)]).toEqual([null, 0.5, null])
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
