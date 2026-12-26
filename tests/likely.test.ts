// The likely end, reckoned by hand: what the session before took, how it is held, and what a first session may say.
import { expect, test } from 'claude-code/testing'
import { type Asked, asTold, factorsOf, fullIn, inTheirRounds, isTooMuch, likelyOf, moveOf, leftIn, partsIn, saidIn, withoutTakenBack } from '../mod/core/likely.ts'
import { forecastOf, minutesByJob } from '../mod/core/forecast.ts'
import type { Helper, LogLine, Plan, PlannedItem, Ruling } from '../mod/core/records.ts'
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
    ['a gap of 20 minutes counts and one of 21 does not', factorOf(past('s0', { ...counted, minutes: 200 }, [[-9000, -8900], [-8880, -8800], [-8779, -8759]])), { minutes: 1.1, agents: 1.5 }],
    ['8 is held at 2', factorOf(past('s0', { ...counted, minutes: 25 }, [[-9000, -8900], [-8900, -8800]])), { minutes: 2, agents: 1 }],
    ['a half is held at 1', factorOf(past('s0', { ...counted, minutes: 400 }, [[-9000, -8900], [-8900, -8800]])), { minutes: 1, agents: 1 }],
    // A first session is asked before anything is measured, so its minutes say nothing, and an older one's may.
    ['counted before anything was measured', factorOf(past('s0', { minutes: 0, agents: 1, parts: 1 }, [[-9000, -8960], [-8960, -8950]])), { minutes: null, agents: null }],
    ['the same behind one that had measured', factorOf(two, past('s1', { ...counted, minutes: 0 }, [[-900, -800], [-800, -700]])), { minutes: 2, agents: 1 }],
    ['cut short, 2 of 20 agents sent', factorOf(two, past('s1', { minutes: 300, agents: 20, parts: 9 }, [[-900, -885], [-885, -870]])), { minutes: 2, agents: 1 }],
    ['a first figure of two parts, whose agents are held at 3', factorOf(past('s0', { minutes: 25, agents: 0, parts: 2 }, [[-9000, -8900], [-8900, -8800], [-8800, -8790], [-8800, -8790]])), { minutes: 2, agents: 3 }],
    // The night and the days between two agents are no work, and neither is what a computer that slept adds to a round.
    ['closed for days, once with an agent at work', factorOf(past('s0', counted, [[-9000, -8900], [-8890, null], [-4000, -3910]])), { minutes: 1.9, agents: 1.5 }],
    ['a computer that slept', factorOf(past('s0', { ...counted, minutes: 200 }, [[-9000, -8000], [-7000, -6990]])), { minutes: 1.55, agents: 1 }],
    ['nothing before it', factorOf(), null],
    ['written before the count was', factorOf(two, past('s1', null, [[-900, -800], [-800, -700]])), { minutes: 2, agents: 1 }],
    ['ended after one agent', factorOf(two, past('s1', counted, [[-900, -800]])), { minutes: 2, agents: 1 }],
  ]
  for (const [name, found, wanted] of cases) expect([name, found]).toEqual([name, wanted])

  // A round a message began counts as well, and what ran before the count does not.
  const again = past('s0', { ...counted, minutes: 200 }, [[-10_100, -9900], [-9000, -8900]])
  again.lines.push(line('messaged', 's0', -8000, { agent: 's0-1', round: 2 }), line('ended', 's0', -7900, { agent: 's0-1', round: 2, state: 'stopped' }))
  expect(factorOf(again)).toEqual({ minutes: 1.5, agents: 1 })
})

test('the likely end and its range, with a session before and in a first one', () => {
  const ask = (given: Partial<Asked> & { readonly count?: number | null; readonly parts: Asked['parts'] }) =>
    likelyOf({
      ...{ forecast: { minutes: given.count === undefined ? 60 : given.count, toCome: ['build', 'review-code'] }, factors: null, isOfOtherWork: false },
      ...{ session: 'now', helpers: [], lines: [] },
      ...given,
    })
  const parts = (all: number, open: number, isBegun = true) => ({ all, open, toBegin: open, waiting: 0, planned: 2 * all, isBegun })
  const factors = { minutes: 2, agents: 4 }
  const least = (from: number) => ({ from, likely: null, to: null })
  const cases: readonly (readonly [string, ReturnType<typeof ask>, object | null])[] = [
    ['a factor of 2', ask({ parts: parts(6, 6), factors }), { basis: 'last', minutes: { from: 60, likely: 120, to: 240 }, agents: { from: 4, likely: 8, to: 12 } }],
    // Of 3 agents times 4 one has gone out since, so 11 are left.
    ['agents counted before', ask({ parts: parts(6, 6), factors, lines: [line('counted', 'now', -30, { minutes: 90, agents: 3, parts: 6 })], helpers: [helper('A', 'now', -20)] }), { basis: 'last', minutes: { from: 60, likely: 120, to: 240 }, agents: { from: 5.5, likely: 11, to: 16.5 } }],
    ['the last one at work', ask({ parts: parts(6, 1), factors: { minutes: 1, agents: 1 }, forecast: { minutes: 5, toCome: [] } }), { basis: 'last', minutes: { from: 2.5, likely: 5, to: 10 }, agents: { from: 0, likely: 0, to: 0 } }],
    ['a small work behind one that had measured nothing', ask({ parts: parts(1, 1), factors: { minutes: null, agents: null }, count: 50 }), { basis: 'parts', minutes: { from: 50, likely: 100, to: 200 }, agents: { from: 2, likely: 3, to: 6 } }],
    ['no job measured', ask({ parts: parts(6, 6), factors, count: null }), null],
    ['a first session, before both have reported', ask({ parts: parts(6, 6, false) }), null],
    ['then the least', ask({ parts: parts(9, 7) }), { basis: 'count', minutes: least(60), agents: least(2) }],
    ['with a quarter landed a rough time', ask({ parts: parts(8, 6) }), { basis: 'parts', minutes: { from: 60, likely: 120, to: 240 }, agents: { from: 2, likely: 10, to: 15 } }],
    ['a small one', ask({ parts: parts(2, 2) }), { basis: 'parts', minutes: { from: 60, likely: 120, to: 240 }, agents: { from: 2, likely: 3, to: 6 } }],
  ]
  for (const [name, found, wanted] of cases) expect([name, found]).toEqual([name, wanted])

  // Told as 12:30 an hour and a half before, 12:44:30 is told as 12:45 from close by, which is no news of the work.
  const lines = [line('reported', 'now', -60, { agent: 'B', round: 1 }), line('toldEnd', 'now', -50, { end: at(44.5) })]
  const held = ask({ parts: parts(6, 6), factors, count: 10, lines })
  expect(held === null ? null : moveOf(held, saidIn(lines, 'now')[0] ?? null, now, 10)).toBe('same')
})

test('a later end counts from a quarter of an hour on, and an earlier one only where its whole range lies before the one told, and that one has stood for as long', () => {
  const told = (minutes: number, isLeast = false) => ({ at: at(-60), end: at(minutes), parts: 6, isLeast, as: [] })
  const likely = (minutes: number, to = minutes) => ({ basis: 'last', minutes: { from: 0, likely: minutes, to }, agents: { from: 0, likely: 0, to: 0 } }) as const
  const least = { ...likely(0), minutes: { from: 100, likely: null, to: null } }
  for (const [name, move, wanted] of [
    ['later by ten minutes', moveOf(likely(40), told(30), now), 'same'],
    ['by fifteen', moveOf(likely(45), told(30), now), 'later'],
    ['by less than a quarter', moveOf(likely(180), told(150), now), 'same'],
    ['earlier by 25 minutes', moveOf(likely(10), told(35), now), 'same'],
    ['by 30, and its range ends before that', moveOf(likely(10, 30), told(40), now), 'earlier'],
    ['by 30, and it can take as long', moveOf(likely(10, 40), told(40), now), 'same'],
    ['the same, told fourteen minutes ago', moveOf(likely(10, 30), { ...told(40), at: at(-14) }, now), 'same'],
    // Until a builder and a reader have reported, the time told rests on another session.
    ['by 15 before this session has begun', moveOf(likely(10, 40), told(25), now, 0, false), 'earlier'],
    // What is counted now says that the time told cannot hold.
    ['due, with ten minutes counted', moveOf(likely(10), told(5), now, 10), 'later'],
    ['nothing told yet', moveOf(likely(5), null, now), 'first'],
    // A least is no time of the clock, so behind it the first time is told anew, and a time goes where only it is left.
    ['a time behind a least', moveOf(likely(100), told(100, true), now), 'first'],
    ['a least behind a time', moveOf(least, told(100), now), 'gone'],
    ['a least behind one', moveOf(least, told(100, true), now), 'same'],
  ] as const) {
    expect([name, move]).toEqual([name, wanted])
  }
  // That it is due any moment is news once, and not at each end of an agent behind it.
  const due = (isAnyMoment: boolean, minutes = 0) => moveOf(likely(minutes), { ...told(-20), at: at(-22), as: isAnyMoment ? ['anyMoment'] : [] }, now, minutes)
  // What was said two minutes before that end was "in about 5 minutes", and nobody has heard since that it takes longer.
  expect([due(false), due(true), due(true, 8)]).toEqual(['later', 'same', 'later'])
  // How it was told stands in the log beside it, and a line without that named no pause.
  const ofLine = (fields: JsonObject) => saidIn([line('toldEnd', 'now', -22, { end: at(-20), ...fields })], 'now')[0]
  const ways: readonly JsonObject[] = [{ as: 'gone' }, { as: 'anyMoment' }, {}, { as: ['least', 'week'] }, { as: ['gone', 'paused'] }]
  expect(ways.map(ofLine)).toMatchObject([
    { end: at(-20), as: ['gone'], isLeast: true },
    { as: ['anyMoment'], isLeast: false },
    { as: [], isLeast: false },
    { as: ['least', 'week'], isLeast: true },
    { as: ['gone', 'paused'], isLeast: true },
  ])
  // What stands is told again by its own moment, and one whose moment has just passed is due any time.
  const again = (minutes: number, said: number) => asTold(likely(minutes), told(said), 'same', now)
  expect([again(3, 15), again(8, -1)]).toMatchObject([
    { likely: { minutes: { from: 0, likely: 15, to: 15 } }, end: at(15) },
    { likely: { minutes: { from: 0, likely: 1, to: 8 } }, end: at(-1) },
  ])
  // The rounded moment can lie up to two and a half minutes ahead. Told as due any moment, it stays that, or it would be news again.
  expect(asTold(likely(0.4, 1), { ...told(2), as: ['anyMoment'] }, 'same', now).likely.minutes.likely).toBe(0.4)
  // The log has the first in front and the last behind, each taken as it was told, and another session's end is none. A line
  // with a list holds the end as it was told, which is taken so however near it was.
  const lines = [line('toldEnd', 'now', -30, { end: at(50) }), line('toldEnd', 'now', -20, { end: at(118) }), line('toldEnd', 'now', -10, { end: at(50), as: [] })]
  expect([saidIn(lines, 'now').map(({ end }) => end), saidIn(lines, 'next')]).toEqual([[at(60), at(120), at(50)], []])
  // That nobody is planned any more is no end. It is news again once one was told, and not where one was taken back.
  const none = line('toldEnd', 'now', -5, { end: at(-5), agents: 7, as: ['noneLeft'] })
  const behind = (as: string) => leftIn([...lines, none, line('toldEnd', 'now', -4, { end: at(50), as: [as] })], 'now')
  expect([saidIn([none], 'now'), leftIn(lines, 'now'), leftIn([none], 'now'), leftIn([none], 'next'), behind('gone'), behind('week')]).toEqual([[], null, 7, null, 7, null])
})

test('what the week holds is reckoned up to its new beginning, and told once in each session', () => {
  const need = { share: 69, stop: 80, need: 33, within: 1, hasExtra: false }
  expect([isTooMuch(need), isTooMuch({ ...need, within: 60 / 500 })]).toEqual([true, false])
  const lines = [line('weekFull', 'before', -900, { stop: 80, hasExtra: false })]
  expect([fullIn(lines, 'before'), fullIn(lines, 'now')]).toMatchObject([{ stop: 80, hasExtra: false }, null])
})

test('a night in a round makes no job long, and a round that a message began is not counted from the first', () => {
  const buildOf = (...rounds: readonly (readonly [number, string])[]) =>
    minutesByJob(
      rounds.map(([, session], index) => helper(`B${String(index)}`, session, -700)),
      rounds.map(([minutes, session], index) => line('reported', session, minutes - 700, { agent: `B${String(index)}`, round: 1 })),
      'now',
    ).get('build')
  expect([buildOf([30, 'now'], [40, 'now'], [600, 'now']), buildOf([40, 'now'], [600, 'now'])]).toEqual([35, 40])
  // Of an earlier session, where this one has the night alone, and the bound where nothing else is known.
  expect([buildOf([600, 'now'], [40, 'before']), buildOf([600, 'now'])]).toEqual([40, 300])

  const again = [helper('A', 'now', -130, { item: 'S1', state: 'running', report: null })]
  const item = { id: 'S1', title: 'S1', paths: ['src/a.ts'], requirements: [], premises: [] }
  const left = (helpers: readonly Helper[]) =>
    forecastOf({ kind: 'build', plan: { format: 1, sessions: [], items: [item] }, session: { name: 'now', way: 'quick', branch: 'now', stages: [] }, helpers }, new Map([['build', 40]]), now)?.minutes
  expect([left(again), left(inTheirRounds(again, [line('messaged', 'now', -1, { agent: 'A', round: 2 })]))]).toEqual([0, 39])
})

test('the parts are counted over the whole plan of the session, and one is done once it has landed', () => {
  const item = (id: string, given: Partial<PlannedItem> = {}): PlannedItem => ({
    ...{ id, title: id, paths: [`src/${id}.ts`], requirements: [], premises: [] },
    ...given,
  })
  const items = [item('S1', { landed: '0a1b2c3' }), item('S2'), item('S3', { dropped: 'No.' }), item('S4', { paths: [] }), item('S5', { stage: 'whole', paths: [] })]
  const of = (helpers: readonly Helper[], way: 'quick' | 'simple' = 'simple', final: { hasProofs: boolean } | null = null) =>
    partsIn({
      ...{ kind: 'build', plan: { format: 1, sessions: [], items }, helpers, final },
      session: { name: 'now', way, branch: 'now', stages: [] },
    })
  // S2 was read and waits for its landing, and a study never lands.
  const built = [helper('A', 'now', -90, { item: 'S2' }), helper('B', 'now', -90, { item: 'S4', job: 'research' })]
  expect(of(built)).toEqual({ all: 3, open: 1, toBegin: 0, waiting: 0, planned: 7, isBegun: false })
  // An agent that ended with no report leaves its part to begin.
  expect(of([helper('A', 'now', -90, { item: 'S2', state: 'failed', report: null })])).toMatchObject({ open: 2, toBegin: 2 })
  expect(of([...built, helper('C', 'now', -90, { item: 'S2', job: 'review-code' })])?.isBegun).toBe(true)
  expect(of([...built, helper('C', 'before', -90, { item: 'S2', job: 'review-code' })])?.isBegun).toBe(false)
  // Who read the plan before anybody built tells nothing of how long the parts are read.
  expect(of([...built, helper('C', 'now', -90, { item: 'now-REQUIREMENTS', job: 'review-code' })])?.isBegun).toBe(false)
  // What the coordinator built itself has landed, and no agent reports that it built it.
  expect(of([helper('C', 'now', -90, { item: 'S1', job: 'review-code' })])?.isBegun).toBe(true)
  // Nobody reads at the lowest level, so nobody is waited for.
  expect(of(built, 'quick')?.isBegun).toBe(true)
  // The two who read the whole work once more are planned as well, and come last.
  expect(of(built, 'quick', { hasProofs: false })).toMatchObject({ planned: 5, isBegun: true })
  expect(of([built[0] ?? helper('A', 'now', -90)])?.open).toBe(2)

  // Drafts land nowhere and have no reader, so they are done once their writer has reported and the person has approved them.
  const evidence = [{ at: '2026-01-02T03:04:05+00:00', kind: 'look', what: 'ruling 1', result: 'Fits', commit: null, landing: null }] as const
  const requirement = { id: 'REQ-1', statement: 'Two looks.', source: 'sentence 1', proof: 'no command decides taste', kind: 'reading' } as const
  const drafts = item('S6', { paths: ['C:/data/orchestra/shop/design/look'], requirements: ['REQ-1'] })
  const planOf = (isApproved: boolean): Plan => ({ format: 1, sessions: [], requirements: [isApproved ? { ...requirement, evidence } : requirement], items: [drafts, item('S7')] })
  const drawn = (agents: readonly Helper[], isApproved: boolean, rulings?: readonly Ruling[]) =>
    partsIn({ kind: 'build', helpers: agents, session: { name: 'now', way: 'thorough', branch: 'now', stages: [] }, plan: planOf(isApproved) }, [], rulings)
  const writer = helper('S6-BUILD', 'now', -90, { item: 'S6' })
  expect([drawn([], false), drawn([writer], false), drawn([writer], true)].map((parts) => parts?.open)).toEqual([2, 2, 1])
  // A repair of them is under way.
  expect(drawn([{ ...writer, state: 'running' }], true)?.open).toBe(2)

  // Once the person takes the approval back they are open again, and whoever made them counts no more, but for one who is at
  // work or whose round began after the approval.
  const word = { number: 1, answer: 'Fits', replaces: null, withdraws: null } as unknown as Ruling
  const back = [word, { ...word, number: 2, answer: 'No.', withdraws: 1 }]
  expect([[word], back].map((rulings) => drawn([writer], true, rulings)?.open)).toEqual([1, 2])
  const [early, again] = [{ ...writer, dispatchedAt: '2026-01-02T02:00:00+00:00' }, { ...writer, dispatchedAt: '2026-01-02T05:00:00+00:00' }]
  const left = (one: Helper, rulings: readonly Ruling[]) => withoutTakenBack([one], planOf(true), rulings).length
  expect([left(early, [word]), left(early, back), left({ ...early, state: 'running' }, back), left(again, back)]).toEqual([1, 0, 1, 1])
})
