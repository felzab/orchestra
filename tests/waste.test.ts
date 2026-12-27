// When a session is told that it takes more than it needs.
import { expect, test } from 'claude-code/testing'
import type { Helper, LogLine, Plan, PlannedItem, Session, Work } from '../mod/core/records.ts'
import { timeAt } from '../mod/core/time.ts'
import { findWaste, type WasteSign } from '../mod/core/waste.ts'
import { wasteTexts } from '../mod/text/savings.ts'
import { me, recorded } from './caller.ts'

const [first] = recorded.sessions
if (first === undefined) throw new Error('no session')
const session: Session = { ...first, number: 2, name: 'shop-2', branch: 'shop-2' }
const work: Work = { ...recorded, sessions: [first, session] }

const start = Date.parse('2026-01-02T03:00:00+00:00')
const at = (minutes: number): string => timeAt(start + minutes * 60_000)
const line = (kind: string, given: object): LogLine => ({
  ...{ at: at(0), kind, session: 'shop-2', conversation: me },
  ...given,
})

/** So many agents of a job in a session that reported, each after `minutes` and with `use`. */
const agents = (of: string, job: string, count: number, minutes: number, use?: number, given: Partial<Helper> = {}) => {
  const names = Array.from({ length: count }, (_, index) => `S${String(index + 1)}-${of}-${job}`)
  const helpers = names.map((name): Helper => ({
    ...{ name, session: of, state: 'reported', report: 'a.md', job, item: name.split('-')[0] ?? '', dispatchedAt: at(0) },
    ...(use === undefined ? {} : { use }),
    ...given,
  }))
  return { helpers, log: names.map((agent) => line('reported', { session: of, agent, round: 1, at: at(minutes) })) }
}

/** So many items, of which those in `derived` rest on nothing the person said. */
const planOf = (count: number, { paths = ['src/a.ts'], derived = [], repairs = [], landed = [], earlier = 0 }: {
  readonly paths?: readonly string[]
  readonly derived?: readonly number[]
  /** Those that rest on an entry of the ledger alone. */
  readonly repairs?: readonly number[]
  readonly landed?: readonly number[]
  /** So many more landed in the session before. */
  readonly earlier?: number
} = {}): Plan => {
  const numbers = Array.from({ length: count + earlier }, (_, index) => index + 1)
  return {
    format: 1,
    sessions: [],
    requirements: numbers.map((number) => ({
      ...{ id: `REQ-${String(number)}`, statement: 'It adds up.', proof: 'pnpm test', kind: 'test' as const, session: number > count ? 'shop-1' : 'shop-2' },
      source: derived.includes(number) ? 'derived: the till' : repairs.includes(number) ? 'derived: L-1' : 'sentence 1, derived: the till',
    })),
    items: numbers.map((number): PlannedItem => ({
      ...{ id: `S${String(number)}`, title: 'The till', paths, requirements: [`REQ-${String(number)}`], premises: [] },
      ...(number > count || landed.includes(number) ? { landed: 'abc' } : {}),
    })),
  }
}

const looked = (parts: number, sign = 'firstLook', job: string | null = null) => line('waste', { sign, job, parts })
const saidOf = (signs: readonly WasteSign[]): readonly string[] => signs.flatMap(({ sentence }) => sentence ?? [])

test('a job is named once five of its agents took twice what they took before and five more are to come', () => {
  interface Case {
    readonly job?: string
    readonly reported?: number
    /** The minutes and the use of an agent now. In the session before they were 10 and 1. */
    readonly now?: readonly [number, number?]
    readonly parts?: number
    readonly before?: ReturnType<typeof agents>
    readonly noted?: readonly LogLine[]
    /** How many waited a night. */
    readonly late?: number
    /** The name of the session before. */
    readonly previous?: string
    readonly said: string | null
  }
  const minutes = wasteTexts.dear('build', { minutes: 2, use: null }, 5)
  const cases: Readonly<Record<string, Case>> = {
    'five, twice the minutes, five to come': { said: minutes },
    'four reported': { reported: 4, parts: 9, said: null },
    'four to come': { parts: 9, said: null },
    '1.9 times both': { now: [19, 1.9], said: null },
    'twice the use alone': { now: [10, 2], said: wasteTexts.dear('build', { minutes: null, use: 2 }, 5) },
    'both, and no unit is shown': {
      now: [30, 2.5],
      said:
        'An agent with the job build takes 3.0 times the minutes and 2.5 times the usage that one took in the session before, ' +
        'and 5 more are still to go out. Look for the cause in their reports and change the orders still to come, without ' +
        'taking away a check, a review or a reading.',
    },
    'no use before': { before: agents('shop-1', 'build', 3, 10), now: [20, 9], said: minutes },
    'no agent before': { before: agents('shop-1', 'research', 3, 10, 1), said: null },
    'two agents before': { before: agents('shop-1', 'build', 2, 10, 1), said: null },
    'three of five that waited a night': { now: [10, 1], late: 3, said: null },
    'before a session that planned': { before: agents('shop-plan', 'build', 3, 10, 1), previous: 'shop-plan', said: null },
    'another effort before': { before: agents('shop-1', 'build', 3, 10, 1, { effort: 'low' }), said: null },
    'another model before': { before: agents('shop-1', 'build', 3, 10, 1, { model: 'haiku' }), said: null },
    'a job that reads': { job: 'review-code', before: agents('shop-1', 'review-code', 3, 10, 1), now: [90, 9], said: null },
    'named already': { noted: [looked(10, 'dear', 'build')], said: null },
    'named in the session before': { noted: [{ ...looked(10, 'dear', 'build'), session: 'shop-1' }], said: minutes },
  }
  for (const [name, one] of Object.entries(cases)) {
    const { job = 'build', reported = 5, now = [20, 1], parts = 10, before = agents('shop-1', job, 3, 10, 1), noted = [], previous = 'shop-1' } = one
    const here = agents('shop-2', job, reported, ...now)
    const ends = here.log.map((given, index) => (index < (one.late ?? 0) ? { ...given, at: at(500) } : given))
    const facts = {
      ...{ work: { ...work, sessions: [{ ...first, name: previous }, session] }, session, plan: planOf(parts), helpers: [...before.helpers, ...here.helpers] },
      log: [...before.log, ...ends, looked(parts), ...noted],
    }
    expect([name, saidOf(findWaste(facts))]).toEqual([name, one.said === null ? [] : [one.said]])
  }
})

test('a plan that has grown by half names once the open parts that rest on nothing the person said', () => {
  const grown = { derived: [1, 9, 10], repairs: [8, 11], landed: [1] }
  const cases: readonly (readonly [string, number, readonly LogLine[], Partial<WasteSign> | null])[] = [
    ['the first look says nothing', 8, [], { sign: 'firstLook', parts: 8, sentence: null }],
    ['8 to 11', 11, [looked(8)], null],
    ['8 to 12', 12, [looked(8)], { sign: 'grown', parts: 12, sentence: wasteTexts.grown(8, 12, ['S9', 'S10']) }],
    ['named at 12', 17, [looked(8), looked(12, 'grown')], null],
    ['12 to 18', 18, [looked(8), looked(12, 'grown')], { sign: 'grown', parts: 18, sentence: wasteTexts.grown(12, 18, ['S9', 'S10']) }],
  ]
  for (const [name, parts, log, sign] of cases) {
    for (const earlier of [0, 20]) {
      const found = findWaste({ work, session, plan: planOf(parts, { ...grown, earlier }), helpers: [], log })
      expect([name, earlier, found]).toEqual([name, earlier, sign === null ? [] : [{ job: null, ...sign }]])
    }
  }
  const none = findWaste({ work, session, plan: planOf(12), helpers: [], log: [looked(8)] })
  expect(none).toEqual([{ sign: 'grown', job: null, parts: 12, sentence: null }])
})
