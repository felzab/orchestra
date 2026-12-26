// What the plan says of a requirement at this moment, and that no session ends while one is owed.
import type { EngineInterface } from 'claude-code'
import { expect, test } from 'claude-code/testing'
import type { Amendment, Plan, PlannedItem, Session } from '../mod/core/records.ts'
import { type RequirementState, tableOf } from '../mod/core/requirement-table.ts'
import type { JsonObject } from '../mod/core/types.ts'
import { answerCall } from '../mod/ops/do.ts'
import { planParts } from '../mod/ops/end-plan.ts'
import { end } from '../mod/ops/end.ts'
import { planShow } from '../mod/ops/plan-show.ts'
import { plan } from '../mod/ops/plan.ts'
import { callOf, data, makeCaller, me, recorded, run, worked } from './caller.ts'

type Requirement = NonNullable<Plan['requirements']>[number]

test('a requirement has the first state that holds, and evidence counts for its own landing and in its own kind', () => {
  const [session] = recorded.sessions as readonly [Session]
  const beside = { amendments: [], rulings: [] }
  const changing: Partial<PlannedItem> = { paths: ['src/till.ts'] }
  const requirement: Requirement = { id: 'REQ-1', statement: 'It adds up.', source: 'sentence 1', proof: 'A test', kind: 'test' }
  const shown = (landing: string | null, kind: 'test' | 'reading' = 'test') => ({
    evidence: [{ at: recorded.createdAt, kind, what: 'pnpm test', result: '0', commit: landing, landing }],
  })
  type Case = readonly [string, RequirementState, string | undefined, Partial<Requirement>, Partial<PlannedItem>?]
  const cases: readonly Case[] = [
    ['nothing built', 'open', undefined, {}],
    ['landed', 'built', 'b2', {}],
    ['shown for this landing', 'proven', 'b2', shown('b2')],
    ['shown for an earlier landing', 'built', 'b2', shown('a1')],
    ['shown for a landing that was taken back', 'open', undefined, shown('a1')],
    ['shown where nothing lands', 'proven', undefined, shown(null)],
    ['the same, of an item that changes files by now', 'open', undefined, shown(null), changing],
    ['shown in the kind the plan names', 'proven', 'b2', { kind: 'test', ...shown('b2') }],
    ['shown in another kind', 'built', 'b2', { kind: 'test', ...shown('b2', 'reading') }],
    ['carried outside', 'carried', 'b2', { carried: { holder: 'person', ruling: 1 } }],
    ['carried to a session to come', 'carried', undefined, { carried: { holder: 'shop-2', ruling: null } }],
    ['carried to a session that has begun', 'open', undefined, { carried: { holder: 'shop-1', ruling: null } }],
    ['amended as not built', 'amended', 'b2', { notBuilt: 'AM-1', ...shown('b2') }],
    ['dropped', 'dropped', 'b2', { dropped: { ruling: 1 }, notBuilt: 'AM-1', ...shown('b2') }],
  ]
  for (const [name, state, landed, change, more] of cases) {
    const item: PlannedItem = { id: 'S1', title: 'The till', paths: [], requirements: ['REQ-1'], premises: [], ...more }
    const other: PlannedItem = { ...item, id: 'S2', requirements: ['REQ-12'], landed: 'c3' }
    const items = [other, landed === undefined ? item : { ...item, landed }]
    const plan: Plan = { format: 1, sessions: [], requirements: [{ ...requirement, ...change }], items }
    const work = { ...recorded, sessions: [{ ...session, branch: 'shop-1' }] }
    expect([name, tableOf({ plan, work, ...beside })[0]?.state]).toEqual([name, state])
  }
})

const shop = `${data}/shop`
const begun = { conversations: [{ id: me, title: null, since: recorded.createdAt }] }
const shown = (landing: string) => ({
  evidence: [{ at: recorded.createdAt, kind: 'test' as const, what: 'pnpm test', result: '0', commit: landing, landing }],
})
/** REQ-<n>, of the session `shop-1` unless `change` says other. */
const numbered = (number: number, change: Partial<Requirement> = {}): Requirement => ({
  ...{ id: `REQ-${String(number)}`, statement: 'It adds up.', source: 'sentence 1', proof: 'A test', kind: 'test' },
  ...{ session: 'shop-1', ...change },
})
/** REQ-1, which the person's look showed to hold: their answer is ruling 1. */
const seen = numbered(1, {
  kind: 'look',
  evidence: [{ at: recorded.createdAt, kind: 'look', what: 'ruling 1', result: 'Fits', commit: null, landing: 'b2' }],
})
const older = numbered(1, { statement: 'It adds.', ...shown('b2') })
const ruling = (number: number, withdraws: number | null = null) => ({
  ...{ number, at: recorded.createdAt, session: 'shop-1', question: null, options: [], recommended: null },
  ...{ answer: 'It looks right', reach: 'question', source: 'chat', withdraws, sets: null },
})
/** An amendment that gave these requirements other words. */
const reworded = (...ids: readonly string[]): Amendment => {
  const words = (statement: string) => ({ statement, proof: 'test: A test' })
  const changes = ids.map((id) => ({ requirement: id, planned: words('It adds.'), built: words('It adds up.') }))
  return {
    ...{ id: 'AM-1', at: recorded.createdAt, changes, reason: 'It was wrong.', evidence: 'pnpm test' },
    ...{ decidedBy: 'coordinator', ruling: null, specificationLines: [], costOfReversal: 'Nothing.' },
  }
}

/** The work `shop` with these requirements, all on S1, whose work landed as `b2`, but for the `loose`, and these sessions. */
function workOf(
  requirements: readonly Requirement[],
  { amended, rulings = [], sessions, request = '1. It adds up.\n' }: Given = {},
  loose: readonly Requirement[] = [],
) {
  const file = `${shop}/work.json`
  const item = { id: 'S1', title: 'The till', paths: [], requirements: requirements.map(({ id }) => id), premises: [] }
  const planned = { number: 3, name: 'shop-3', state: 'planned', specification: null, preconditions: [] }
  const recordedPlan = { format: 1, sessions: [planned], requirements: [...requirements, ...loose], items: [{ ...item, landed: 'b2' }] }
  const engine = makeCaller({
    files: {
      ...worked(me, begun).files,
      ...(sessions === undefined ? {} : { [file]: JSON.stringify({ ...recorded, sessions }) }),
      [`${shop}/plan.json`]: JSON.stringify(recordedPlan),
      [`${shop}/request.md`]: request,
      ...(rulings.length === 0
        ? {}
        : { [`${shop}/rulings.jsonl`]: rulings.map((one) => `${JSON.stringify(one)}\n`).join('') }),
      ...(amended === undefined ? {} : { [`${shop}/amendments.jsonl`]: `${JSON.stringify(amended)}\n` }),
    },
  })
  const $ = { ...engine.$, agent: { list: () => Promise.resolve([]) } } as unknown as EngineInterface
  const operations = [plan($), planShow($), end($, planParts($))]
  const call = (name: string, input: JsonObject = {}) =>
    answerCall($, { operations }, callOf(name, 'coordinator', input), run)
  return {
    call,
    /** What a call of `end` came to: its exit code, the requirements it names, and whether it recorded the end. */
    end: async () => {
      const { text, exitCode } = await call('end')
      const { sessions: now } = JSON.parse(engine.files.get(file) ?? '') as { sessions: readonly Session[] }
      return [exitCode, text.match(/REQ-\d+/g) ?? [], now.at(-1)?.end !== null]
    },
  }
}
interface Given {
  readonly amended?: Amendment
  readonly rulings?: readonly object[]
  readonly sessions?: readonly Session[]
  readonly request?: string
}

test('each state is printed with the item, the session and what proves it', async () => {
  const { call } = workOf(
    [
      numbered(1),
      numbered(2, shown('b2')),
      numbered(3, { notBuilt: 'AM-2' }),
      numbered(4, { carried: { holder: 'person', ruling: null } }),
      numbered(5, { dropped: { ruling: 1 } }),
      // Its item has landed, and it owes its new words a proof all the same.
      numbered(6),
      numbered(7, shown('b2')),
    ],
    { amended: reworded('REQ-6', 'REQ-7') },
    [numbered(8, { session: 'shop-3' }), numbered(9)],
  )
  const { text } = await call('plan-show')
  const proof = 'shown by the test pnpm test, which ended with exit code 0, at the Git commit b2'
  const lines = [
    ['built and not shown to hold', ''],
    ['shown to hold', ` · ${proof}`],
    ['left out by a change of the plan', ''],
    ['passed on to you', ''],
    ['given up on your word', ''],
    ['still open', ''],
    ['shown to hold', ` · ${proof}`],
  ].map(([state = '', behind = ''], index) => `- REQ-${String(index + 1)} "It adds up.": ${state} · S1 · shop-1${behind}`)
  // A session cuts its work into items only once it has begun.
  lines.push(
    '- REQ-8 "It adds up.": still open · for the session shop-3',
    '- REQ-9 "It adds up.": still open · not yet given to any part of the plan · shop-1',
  )
  expect(text).toContain(
    [
      'The requirements: 1 built and not shown to hold; 2 shown to hold; 1 left out by a change of the plan; ' +
        '1 passed on; 1 given up on your word; 3 still open.',
      ...lines,
    ].join('\n'),
  )
})

test('of several proofs the last that ended with 0 is shown, and the last of all only where none did', async () => {
  const [ran, refused] = ['0: Three books', 'Wrong use, refused'].map((result) => ({
    ...{ at: recorded.createdAt, kind: 'driven' as const, what: `shelf list, ${result.slice(0, 5)}`, result, commit: 'b2', landing: 'b2' },
  }))
  if (ran === undefined || refused === undefined) throw new Error('no proof')
  const older = { ...ran, result: '0: No book' }
  const { call } = workOf([
    numbered(1, { kind: 'driven', evidence: [older, ran, refused] }),
    numbered(2, { kind: 'driven', evidence: [{ ...refused, result: 'No answer' }, refused] }),
    // Another landing's counts for nothing.
    numbered(3, { kind: 'driven', evidence: [{ ...ran, landing: 'a1' }, refused] }),
  ])
  const shownIn = (await call('plan-show')).text.match(/with the result "?[^,"]*(?:, refused)?/g)
  expect(shownIn?.map((words) => words.replace(/^with the result "?/, ''))).toEqual(['Three books', 'Wrong use, refused', 'Wrong use, refused'])
})

test('a session ends only once each requirement of it and of the sessions before is closed, and each other is named', async () => {
  const [first] = recorded.sessions
  const second = [
    { ...first, end: recorded.createdAt },
    { ...first, number: 2, name: 'shop-2', ...begun },
  ] as readonly Session[]
  const cases: readonly (readonly [string, readonly Requirement[], Given, unknown])[] = [
    ['one is built and not proven', [numbered(1), numbered(2, shown('b2'))], {}, [1, ['REQ-1'], false]],
    ['each is proven', [numbered(1, shown('b2'))], {}, [0, [], true]],
    ['one was dropped by the person', [numbered(1, { dropped: { ruling: 1 } })], { rulings: [ruling(1)] }, [0, [], true]],
    ['its words were amended', [numbered(1)], { amended: reworded('REQ-1') }, [1, ['REQ-1'], false]],
    // As after an undo in the second session.
    ['one of an earlier session is open again', [numbered(1, shown('a1'))], { sessions: second }, [1, ['REQ-1'], false]],
    ['one of a later session is open', [numbered(1, { session: 'shop-3' })], { sessions: second }, [0, [], true]],
    ['the person saw it and said yes', [seen], { rulings: [ruling(1)] }, [0, [], true]],
    ['they took that back', [seen], { rulings: [ruling(1), ruling(2, 1)] }, [1, ['REQ-1'], false]],
    // As where `amend` was cut off behind its entry: the plan holds the old words and what showed them.
    ['its new words are not in the plan yet', [older], { amended: reworded('REQ-1') }, [1, ['REQ-1'], false]],
    ['the plan has a gap', [numbered(1, shown('b2'))], { request: '1. It adds.\n2. It prints.\n' }, [1, [], false]],
  ]
  for (const [name, requirements, given, came] of cases) {
    expect([name, await workOf(requirements, given).end()]).toEqual([name, came])
  }
})

test('a wish for a later session holds the end up until `plan` has entered it there on their ruling, and the end says so', async () => {
  const given = { request: '1. It adds up.\n2. It prints.\n', rulings: [ruling(1)] }
  const { call, end } = workOf([numbered(1, shown('b2'))], given)
  const held = await call('end')
  expect([held.exitCode, held.text]).toEqual([
    1,
    expect.stringMatching(/in a later session \(shop-3\) gets its requirement there at once, by `plan` .* the field "session" of the requirement, with their ruling on that in its source, and holds nothing up here\./),
  ])
  const wish = { statement: 'It prints.', source: 'sentence 2', proof: 'A page comes out', kind: 'test', session: 'shop-3' }
  // The request asked for it now, so their word alone puts it off.
  const unasked = await call('plan', { requirements: [wish] })
  expect(unasked).toEqual({ exitCode: 1, text: expect.stringContaining('only with the ruling by which they want it there') })
  expect((await end())[0]).toBe(1)
  const agreed = { ...wish, source: 'sentence 2, ruling 1' }
  expect((await call('plan', { requirements: [agreed] })).exitCode).toBe(0)
  expect(await end()).toEqual([0, [], true])
})
