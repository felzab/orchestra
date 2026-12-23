// What the walks and the landings do not see of `findGap`: where nobody is called for, and whom of two it still waits for.
import { expect, test } from 'claude-code/testing'
import { findGap, type Gap, type ItemAsked, type Reading } from '../mod/core/covered.ts'
import type { SessionStage } from '../mod/core/records.ts'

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
