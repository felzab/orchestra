// How what is small is shared out for its repair, and what the walks and the landings do not see of `findGap`: where nobody is called for, and whom of two it still waits for.
import { expect, test } from 'claude-code/testing'
import { findGap, type Gap, type Group, groupFindings, type ItemAsked, type Reading } from '../mod/core/covered.ts'
import type { SessionStage } from '../mod/core/records.ts'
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
    all.map(([path, item], at) => ({ path, entry: { id: `L-${String(at + 1)}`, ...(item === undefined ? {} : { item }) } }))
  const cases: readonly (readonly [string, ReturnType<typeof found>, readonly Group[]])[] = [
    ['one item holds all', found(['src/till.ts'], ['src/sum.ts', 'S2']), [{ item: 'S1', ids: ['L-1', 'L-2'] }]],
    ['of two alike the later', found(['src/sum.ts', 'S1']), [{ item: 'S2', ids: ['L-1'] }]],
    ['two items', found(['src/till.ts'], ['docs/a.md'], ['docs/b.md']), [{ item: 'S2', ids: ['L-2', 'L-3'] }, { item: 'S1', ids: ['L-1'] }]],
    ['a file that no item holds', found(['readme.md', 'S1'], ['readme.md']), [{ item: 'S1', ids: ['L-1'] }, { item: null, ids: ['L-2'] }]],
    ['one that names no file', found([null, 'S2'], [null, 'S4']), [{ item: 'S2', ids: ['L-1'] }, { item: null, ids: ['L-2'] }]],
    ['none', [], []],
  ]
  for (const [name, open, groups] of cases) expect([name, groupFindings(open, { items })]).toEqual([name, groups])
})
