// How what is small is shared out for its repair, and what the walks and the landings do not see of `findGap`: where nobody is called for, and whom of two it still waits for.
import { expect, test } from 'claude-code/testing'
import { findGap, type Gap, type Group, groupFindings, type ItemAsked, type Reading } from '../mod/core/covered.ts'
import type { SessionStage } from '../mod/core/records.ts'
import { coveredTexts } from '../mod/text/covered.ts'
import { planned } from './reviewed.ts'

test('an item that nobody has to read lacks nothing, and of two readers the one without a report is named', () => {
  const stage: SessionStage = { stage: 'slice', number: 1, item: 'S1', commit: 'c1', base: 'c0', tree: null, readers: ['R1', 'R2'] }
  const read: Reading = { stage, reader: 'R1', name: 'R1', round: 1, isReread: false, items: ['S1'], commit: 'c1', at: '', open: [] }
  const ordered = [{ stage, readers: stage.readers.map((reader) => ({ reader, job: 'review-code', last: reader })) }]
  const cases: readonly (readonly [number, Gap | null])[] = [
    [0, null],
    [2, { kind: 'waits', item: 'S1', stage: 'slice', names: ['R2'] }],
  ]
  for (const [needed, gap] of cases) {
    const asked: ItemAsked = { item: 'S1', tips: ['t1'], trees: new Map([['c1', 't1']]), isRepair: false, needed, isUsed: false }
    expect([needed, findGap(asked, { readings: [read], ordered })]).toEqual([needed, gap])
  }
})

test('what is mended together goes out in as few groups as its files allow, each on an item that holds them', () => {
  const items = [
    planned('S1', 'The till', { paths: ['src/till.ts', 'src/sum.ts'] }),
    planned('S2', 'The drawer', { paths: ['src/sum.ts', 'docs'] }),
    planned('S3', 'The note', { paths: ['src/till.ts', 'src/note.ts'], dropped: 'No.' }),
    planned('S4', 'The review', { paths: ['src/till.ts', 'src/sum.ts', 'docs'], stage: 'whole' }),
  ]
  /** Findings by their file, with the item each was given to. */
  const found = (...all: readonly (readonly [string | null, string?])[]) =>
    all.map(([path, item], at) => ({ path, entry: { id: `L-${String(at + 1)}`, class: 'minor' as const, ...(item === undefined ? {} : { item }) } }))
  const cases: readonly (readonly [string, ReturnType<typeof found>, readonly Group[]])[] = [
    ['one item holds all', found(['src/till.ts'], ['src/sum.ts', 'S2']), [{ item: 'S1', ids: ['L-1', 'L-2'] }]],
    ['of two alike the later', found(['src/sum.ts', 'S1']), [{ item: 'S2', ids: ['L-1'] }]],
    ['two items', found(['src/till.ts'], ['docs/a.md'], ['docs/b.md']), [{ item: 'S2', ids: ['L-2', 'L-3'] }, { item: 'S1', ids: ['L-1'] }]],
    ['a file that no item holds', found(['readme.md', 'S1'], ['readme.md']), [{ item: 'S1', ids: ['L-1'] }, { item: null, ids: ['L-2'] }]],
    ['one that names no file', found([null, 'S2'], [null, 'S4']), [{ item: 'S2', ids: ['L-1'] }, { item: null, ids: ['L-2'] }]],
    ['none', [], []],
  ]
  const session = { name: 'shop-2', branch: null }
  for (const [name, open, groups] of cases) {
    expect([name, groupFindings(open, { plan: { format: 1, sessions: [], items }, sessions: [session], session })]).toEqual([name, groups])
  }

  // An item gets none by a file alone where the repair would mark it as built, or where `brief` refuses the order.
  const wish = { id: 'REQ-1', statement: 'The sum is right.', source: 'sentence 1', proof: 'node --test', kind: 'test' as const }
  const states: readonly (readonly [string, object, object, string])[] = [
    ['still to be built', {}, {}, 'S1'],
    ['of a session to come', {}, { session: 'shop-3' }, 'S1'],
    ['its one requirement dropped', { landed: 'c2' }, { dropped: { ruling: 1 } }, 'S1'],
    ['built', { landed: 'c2' }, {}, 'S2'],
    ['made for a finding', {}, { source: 'derived: L-7' }, 'S2'],
  ]
  const own = { paths: ['src/sum.ts'], requirements: ['REQ-1'] }
  for (const [name, item, requirement, holder] of states) {
    const plan = {
      ...{ format: 1 as const, sessions: [], requirements: [{ ...wish, ...requirement }] },
      items: [planned('S1', 'The till', { paths: ['src/sum.ts'], landed: 'c1' }), planned('S2', 'The drawer', { ...own, ...item })],
    }
    const grouped = groupFindings([{ path: 'src/sum.ts', entry: { id: 'L-1' } }], { plan, sessions: [session], session: { ...session, branch: 'shop-2' } })
    expect([name, grouped]).toEqual([name, [{ item: holder, ids: ['L-1'], unweighed: ['L-1'] }]])
  }
  // Where nobody has built it yet it still gets what it was given.
  const plan = { format: 1 as const, sessions: [], items: [planned('S1', 'The till')] }
  const given = groupFindings([{ path: 'readme.md', entry: { id: 'L-1', item: 'S1', class: 'minor' } }], { plan, sessions: [session], session: { ...session, branch: 'shop-2' } })
  expect(given).toEqual([{ item: 'S1', ids: ['L-1'] }])
})

test('the repair of what is small opens with what the person is asked first, only where an idea nobody asked for may be among it', () => {
  const plan = { format: 1 as const, sessions: [], items: [planned('S1', 'The till')] }
  const session = { name: 'shop-2', branch: null }
  const said = (...all: readonly object[]): string =>
    coveredTexts.together(groupFindings(all.map((one, at) => ({ path: 'src/S1.ts', entry: { id: `L-${String(at + 1)}`, ...one } })), { plan, sessions: [session], session }), true)
  const [fault, idea] = [{ class: 'minor' }, { class: 'optional' }]
  expect(said(fault, idea)).toMatch(/^Where L-2 would add something nobody asked for, give it to nobody before the person's yes: .* What is small .*: L-1 and L-2\. /)
  for (const all of [[fault, fault], [fault, {}], [fault, { ...idea, holder: 'person' }]]) expect(said(...all)).not.toContain('nobody asked for, give it to nobody')
})
