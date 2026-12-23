// What the plan says of a requirement at this moment.
import { expect, test } from 'claude-code/testing'
import type { Plan, PlannedItem } from '../mod/core/records.ts'
import { type RequirementState, stateOf } from '../mod/core/requirement-table.ts'
import { recorded } from './caller.ts'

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
