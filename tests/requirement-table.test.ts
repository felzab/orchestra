// What the plan says of a requirement at this moment, and that no session ends while one is owed.
import type { EngineInterface } from 'claude-code'
import { expect, test } from 'claude-code/testing'
import type { Amendment, Plan, PlannedItem, Session } from '../mod/core/records.ts'
import { type RequirementState, stateOf } from '../mod/core/requirement-table.ts'
import { answerCall } from '../mod/ops/do.ts'
import { planParts } from '../mod/ops/end-plan.ts'
import { end } from '../mod/ops/end.ts'
import { planShow } from '../mod/ops/plan-show.ts'
import { callOf, data, makeCaller, me, recorded, run, worked } from './caller.ts'

type Requirement = NonNullable<Plan['requirements']>[number]

test('a requirement has the first state that holds, and evidence counts for its own landing and in its own kind', () => {
  const requirement: Requirement = { id: 'REQ-1', statement: 'It adds up.', source: 'sentence 1', proof: 'A test' }
  const shown = (landing: string | null, kind: 'test' | 'reading' = 'test') => ({
    evidence: [{ at: recorded.createdAt, kind, what: 'pnpm test', result: '0', commit: landing, landing }],
  })
  const cases: readonly (readonly [string, RequirementState, string | undefined, Partial<Requirement>])[] = [
    ['nothing built', 'open', undefined, {}],
    ['landed', 'built', 'b2', {}],
    ['shown for this landing', 'proven', 'b2', shown('b2')],
    ['shown for an earlier landing', 'built', 'b2', shown('a1')],
    ['shown for a landing that was taken back', 'open', undefined, shown('a1')],
    ['shown where nothing lands', 'proven', undefined, shown(null)],
    ['shown in the kind the plan names', 'proven', 'b2', { kind: 'test', ...shown('b2') }],
    ['shown in another kind', 'built', 'b2', { kind: 'test', ...shown('b2', 'reading') }],
    ['carried outside', 'carried', 'b2', { carried: { holder: 'person', ruling: 1 } }],
    ['carried to a session to come', 'carried', undefined, { carried: { holder: 'shop-2', ruling: null } }],
    ['carried to a session that has begun', 'open', undefined, { carried: { holder: 'shop-1', ruling: null } }],
    ['amended as not built', 'amended', 'b2', { notBuilt: 'AM-1', ...shown('b2') }],
    ['dropped', 'dropped', 'b2', { dropped: { ruling: 1 }, notBuilt: 'AM-1', ...shown('b2') }],
  ]
  for (const [name, state, landed, change] of cases) {
    const item: PlannedItem = { id: 'S1', title: 'The till', paths: [], requirements: ['REQ-1'], premises: [] }
    const other: PlannedItem = { ...item, id: 'S2', requirements: ['REQ-12'], landed: 'c3' }
    const items = [other, landed === undefined ? item : { ...item, landed }]
    expect([name, stateOf({ ...requirement, ...change }, items, recorded.sessions)]).toEqual([name, state])
  }
})

const shop = `${data}/shop`
const begun = { conversations: [{ id: me, title: null, since: recorded.createdAt }] }
const shown = (kind: 'test' | 'reading', landing: string | null) => ({
  evidence: [{ at: recorded.createdAt, kind, what: 'pnpm test', result: '0', commit: landing, landing }],
})
/** REQ-<n>, of the session `shop-1` unless `change` says other. */
const numbered = (number: number, change: Partial<Requirement> = {}): Requirement => ({
  ...{ id: `REQ-${String(number)}`, statement: 'It adds up.', source: 'sentence 1', proof: 'A test', kind: 'test' },
  ...{ session: 'shop-1', ...change },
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

/** The work `shop` with these requirements, all on S1, whose work landed as `b2`, and with these sessions. */
function workOf(
  requirements: readonly Requirement[],
  { amended, sessions, request = '1. It adds up.\n' }: Given = {},
) {
  const file = `${shop}/work.json`
  const item = { id: 'S1', title: 'The till', paths: [], requirements: requirements.map(({ id }) => id), premises: [] }
  const planned = { number: 3, name: 'shop-3', state: 'planned', specification: null, preconditions: [] }
  const plan = { format: 1, sessions: [planned], requirements, items: [{ ...item, landed: 'b2' }] }
  const engine = makeCaller({
    files: {
      ...worked(me, begun).files,
      ...(sessions === undefined ? {} : { [file]: JSON.stringify({ ...recorded, sessions }) }),
      [`${shop}/plan.json`]: JSON.stringify(plan),
      [`${shop}/request.md`]: request,
      ...(amended === undefined ? {} : { [`${shop}/amendments.jsonl`]: `${JSON.stringify(amended)}\n` }),
    },
  })
  const $ = { ...engine.$, agent: { list: () => Promise.resolve([]) } } as unknown as EngineInterface
  const call = (name: string) =>
    answerCall($, { operations: [planShow($), end($, planParts($), [])], holds: [] }, callOf(name, 'coordinator'), run)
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
  readonly sessions?: readonly Session[]
  readonly request?: string
}

test('each state is printed with the item, the session and what proves it', async () => {
  const { call } = workOf(
    [
      numbered(1),
      numbered(2, shown('test', 'b2')),
      numbered(3, { notBuilt: 'AM-2' }),
      numbered(4, { carried: { holder: 'person', ruling: null } }),
      numbered(5, { dropped: { ruling: 1 } }),
      // Its item has landed, and it owes its new words a proof all the same.
      numbered(6),
      numbered(7, shown('test', 'b2')),
    ],
    { amended: reworded('REQ-6', 'REQ-7') },
  )
  const { text } = await call('plan-show')
  const proof = 'test: pnpm test, result "0", on b2'
  const lines = [
    ['built, not proven', ''],
    ['proven', ` · ${proof}`],
    ['amended, not built', ''],
    ['carried to "person"', ''],
    ['dropped', ''],
    ['open', ''],
    ['proven', ` · ${proof}`],
  ].map(([state = '', behind = ''], index) => `- REQ-${String(index + 1)} "It adds up.": ${state} · S1 · shop-1${behind}`)
  expect(text).toContain(
    [
      'The requirements: 1 built, not proven; 2 proven; 1 amended, not built; 1 carried; 1 dropped; 1 open.',
      ...lines,
    ].join('\n'),
  )
})

test('a session ends only once each requirement of it and of the sessions before is closed, and each other is named', async () => {
  const [first] = recorded.sessions
  const second = [
    { ...first, end: recorded.createdAt },
    { ...first, number: 2, name: 'shop-2', ...begun },
  ] as readonly Session[]
  const cases: readonly (readonly [string, readonly Requirement[], Given, unknown])[] = [
    ['one is built and not proven', [numbered(1), numbered(2, shown('test', 'b2'))], {}, [1, ['REQ-1'], false]],
    ['a reading stands beside', [numbered(1, shown('reading', 'b2'))], {}, [1, ['REQ-1'], false]],
    ['each is proven', [numbered(1, shown('test', 'b2'))], {}, [0, [], true]],
    ['one was dropped by the person', [numbered(1, { dropped: { ruling: 1 } })], {}, [0, [], true]],
    ['its words were amended', [numbered(1)], { amended: reworded('REQ-1') }, [1, ['REQ-1'], false]],
    // As after an undo in the second session.
    ['one of an earlier session is open again', [numbered(1, shown('test', 'a1'))], { sessions: second }, [1, ['REQ-1'], false]],
    ['one of a later session is open', [numbered(1, { session: 'shop-3' })], { sessions: second }, [0, [], true]],
    ['the plan has a gap', [numbered(1, shown('test', 'b2'))], { request: '1. It adds.\n2. It prints.\n' }, [1, [], false]],
  ]
  for (const [name, requirements, given, came] of cases) {
    expect([name, await workOf(requirements, given).end()]).toEqual([name, came])
  }
})
