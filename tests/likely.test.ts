// The likely end, reckoned by hand: what the session before took, how it is held, and what a first session may say.
import { expect, test } from 'claude-code/testing'
import { type Asked, factorsOf, hasMoved, likelyOf, partsIn } from '../mod/core/likely.ts'
import type { Helper, LogLine, PlannedItem } from '../mod/core/records.ts'
import { timeAt } from '../mod/core/time.ts'
import type { JsonObject } from '../mod/core/types.ts'

const now = Date.UTC(2026, 0, 2, 12)
const at = (minutes: number): string => timeAt(now + minutes * 60_000)
const line = (kind: string, session: string, minutes: number, fields: JsonObject): LogLine => ({
  ...{ at: at(minutes), kind, session, conversation: 'me' },
  ...fields,
})
const helper = (name: string, session: string, from: number, given: Partial<Helper> = {}): Helper => ({
  ...{ name, session, state: 'reported', report: 'a.md', job: 'build', dispatchedAt: at(from) },
  ...given,
})

/** A session with what it first counted and its agents' rounds, each from a minute to a minute, the second with no end. */
function past(name: string, counted: JsonObject | null, rounds: readonly (readonly [number, number | null])[]) {
  return {
    helpers: rounds.map(([from], index) => helper(`${name}-${String(index)}`, name, from)),
    lines: [
      ...(counted === null ? [] : [line('counted', name, -10_000, counted)]),
      ...rounds.flatMap(([, to], index) =>
        to === null ? [] : [line('reported', name, to, { agent: `${name}-${String(index)}`, round: 1 })],
      ),
    ],
  }
}
const factorOf = (...sessions: readonly ReturnType<typeof past>[]) =>
  factorsOf(
    sessions.map((_one, index) => ({ name: `s${String(index)}` })),
    sessions.flatMap(({ helpers }) => helpers),
    sessions.flatMap(({ lines }) => lines),
  )

test('the factor is what the newest session that left one really took, within its bounds', () => {
  const counted = { minutes: 100, agents: 2, parts: 9 }
  const two = past('s0', counted, [[-9000, -8900], [-8950, -8800]])
  const cases: readonly (readonly [string, ReturnType<typeof factorOf>, object | null])[] = [
    ['two agents at once, 200 minutes for 100', factorOf(two), { minutes: 2, agents: 1 }],
    ['a gap of 20 minutes counts and one of 21 does not', factorOf(past('s0', counted, [[-9000, -8900], [-8880, -8800], [-8779, -8759]])), { minutes: 2.2, agents: 1.5 }],
    ['8 is held at 5', factorOf(past('s0', { ...counted, minutes: 25 }, [[-9000, -8900], [-8900, -8800]])), { minutes: 5, agents: 1 }],
    ['a half is held at 1', factorOf(past('s0', { ...counted, minutes: 400 }, [[-9000, -8900], [-8900, -8800]])), { minutes: 1, agents: 1 }],
    ['a first figure of two parts is held at 3', factorOf(past('s0', { minutes: 25, agents: 0, parts: 2 }, [[-9000, -8900], [-8900, -8800], [-8800, -8790], [-8800, -8790]])), { minutes: 3, agents: 3 }],
    // The night and the days between two agents are no work, and neither is what a computer that slept adds to a round.
    ['closed for days, once with an agent at work', factorOf(past('s0', counted, [[-9000, -8900], [-8890, null], [-4000, -3910]])), { minutes: 1.9, agents: 1.5 }],
    ['a computer that slept', factorOf(past('s0', counted, [[-9000, -8000], [-7000, -6990]])), { minutes: 3.1, agents: 1 }],
    ['nothing before it', factorOf(), null],
    ['written before the count was', factorOf(two, past('s1', null, [[-900, -800], [-800, -700]])), { minutes: 2, agents: 1 }],
    ['ended after one agent', factorOf(two, past('s1', counted, [[-900, -800]])), { minutes: 2, agents: 1 }],
  ]
  for (const [name, found, wanted] of cases) expect([name, found]).toEqual([name, wanted])

  // A round a message began counts as well, and what ran before the count does not.
  const again = past('s0', counted, [[-10_100, -9900], [-9000, -8900]])
  again.lines.push(line('messaged', 's0', -8000, { agent: 's0-1', round: 2 }), line('ended', 's0', -7900, { agent: 's0-1', round: 2, state: 'stopped' }))
  expect(factorOf(again)).toEqual({ minutes: 3, agents: 1 })
})

test('the likely end and its range, with a session before and in a first one', () => {
  const ask = (given: Partial<Asked> & { readonly count?: number | null; readonly parts: Asked['parts'] }) =>
    likelyOf({
      ...{ forecast: { minutes: given.count === undefined ? 60 : given.count, toCome: ['build', 'review-code'] }, factors: null },
      ...{ session: 'now', helpers: [], lines: [], now },
      ...given,
    })
  const parts = (all: number, open: number, isBegun = true) => ({ all, open, planned: 2 * all, isBegun })
  const factors = { minutes: 2, agents: 4 }
  const told = (end: number) => ({ lines: [line('toldEnd', 'now', -30, { end: at(end) }), line('counted', 'now', -30, { minutes: 90, agents: 3, parts: 6 })] })
  const least = (from: number) => ({ from, likely: null, to: null })
  const cases: readonly (readonly [string, ReturnType<typeof ask>, object | null])[] = [
    ['a factor of 2', ask({ parts: parts(6, 6), factors }), { basis: 'last', minutes: { from: 60, likely: 120, to: 180 }, agents: { from: 4, likely: 8, to: 12 } }],
    // Of 3 agents times 4 one has gone out since, so 11 are left.
    ['not before the end first told', ask({ parts: parts(6, 6), factors, ...told(200), helpers: [helper('A', 'now', -20)] }), { basis: 'last', minutes: { from: 100, likely: 200, to: 300 }, agents: { from: 5.5, likely: 11, to: 16.5 } }],
    ['once that has passed', ask({ parts: parts(6, 6), factors, lines: told(-1).lines.slice(0, 1) }), { basis: 'last', minutes: { from: 60, likely: 120, to: 180 }, agents: { from: 4, likely: 8, to: 12 } }],
    ['a small work behind a large one', ask({ parts: parts(3, 3), factors: { minutes: 5, agents: 1 } }), { basis: 'last', minutes: { from: 60, likely: 180, to: 180 }, agents: { from: 2, likely: 2, to: 6 } }],
    ['no job measured', ask({ parts: parts(6, 6), factors, count: null }), null],
    ['a first session, before both have reported', ask({ parts: parts(6, 6, false) }), null],
    ['then the least', ask({ parts: parts(9, 7) }), { basis: 'count', minutes: least(60), agents: least(2) }],
    ['with a quarter landed a rough time', ask({ parts: parts(8, 6) }), { basis: 'parts', minutes: { from: 60, likely: 300, to: 450 }, agents: { from: 2, likely: 10, to: 15 } }],
    ['a small one', ask({ parts: parts(2, 2) }), { basis: 'parts', minutes: { from: 60, likely: 90, to: 180 }, agents: { from: 2, likely: 3, to: 6 } }],
  ]
  for (const [name, found, wanted] of cases) expect([name, found]).toEqual([name, wanted])
})

test('the end has moved by a quarter of the minutes left, and not by a tenth', () => {
  const said = at(100)
  for (const [minutes, wanted] of [[110, false], [133, false], [134, true], [80, true], [81, false], [100, false]] as const) {
    expect([minutes, hasMoved(minutes, said, now)]).toEqual([minutes, wanted])
  }
  // Two times that are told alike are no move, however little is left.
  expect([hasMoved(4, at(0), now), hasMoved(5, at(0), now), hasMoved(5, null, now)]).toEqual([false, true, true])
})

test('the parts are counted over the whole plan of the session, and one is done once it has landed', () => {
  const item = (id: string, given: Partial<PlannedItem> = {}): PlannedItem => ({
    ...{ id, title: id, paths: [`src/${id}.ts`], requirements: [], premises: [] },
    ...given,
  })
  const items = [item('S1', { landed: '0a1b2c3' }), item('S2'), item('S3', { dropped: 'No.' }), item('S4', { paths: [] }), item('S5', { stage: 'whole', paths: [] })]
  const of = (helpers: readonly Helper[], way: 'quick' | 'normal' = 'normal') =>
    partsIn({
      ...{ kind: 'build', plan: { format: 1, sessions: [], items }, helpers },
      session: { name: 'now', way, branch: 'now', stages: [] },
    })
  // S2 was read and waits for its landing, and a study never lands.
  const built = [helper('A', 'now', -90, { item: 'S2' }), helper('B', 'now', -90, { item: 'S4', job: 'research' })]
  expect(of(built)).toEqual({ all: 3, open: 1, planned: 6, isBegun: false })
  expect(of([...built, helper('C', 'now', -90, { item: 'S2', job: 'review-code' })])?.isBegun).toBe(true)
  expect(of([...built, helper('C', 'before', -90, { item: 'S2', job: 'review-code' })])?.isBegun).toBe(false)
  // Nobody reads at the lowest level, so nobody is waited for.
  expect(of(built, 'quick')?.isBegun).toBe(true)
  expect(of([built[0] ?? helper('A', 'now', -90)])?.open).toBe(2)
})
