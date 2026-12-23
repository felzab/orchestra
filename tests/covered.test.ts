// Whether an item, or a stage over the session, counts as read, from what is known of its readings alone.
import { expect, test } from 'claude-code/testing'
import { findGap, findStage, type Gap, type ItemAsked, type Ordered, type Reading, tipsOf } from '../mod/core/covered.ts'
import type { SessionStage, Stage } from '../mod/core/records.ts'

const stageOf = (stage: Stage, item: string | null, readers: readonly string[]): SessionStage => ({
  ...{ stage, number: 1, item: item ?? 'S9', commit: 'c1', base: 'c0', tree: null, readers },
})
const orderedFor = (stage: SessionStage, job = 'review-code'): Ordered => ({
  stage,
  readers: stage.readers.map((reader) => ({ reader, job, last: reader })),
})
const readingOf = (stage: SessionStage, reader: string, commit: string, more: Partial<Reading> = {}): Reading => ({
  ...{ stage, reader, name: reader, round: 1, isReread: false, items: [stage.item], commit, at: '', open: [] },
  ...more,
})
const again = (stage: SessionStage, commit: string): Reading =>
  readingOf(stage, 'R1', commit, { round: 2, isReread: true, items: ['S1'] })

test('an item counts as read by the content that was read, and else the first thing that is missing is named', () => {
  const slice = stageOf('slice', 'S1', ['R1'])
  const whole = stageOf('whole', null, ['R1'])
  const two = stageOf('slice', 'S1', ['R1', 'R2'])
  const use = stageOf('exercise', 'S1', ['U1'])
  const read = readingOf(slice, 'R1', 'c1')
  const unread: Gap = { kind: 'unread', item: 'S1', stage: 'slice' }
  const changed: Gap = { kind: 'changed', item: 'S1' }
  // Of `c1` the commit `c3` was made anew with the same content, and `c2` changed something.
  const trees = new Map([['c1', 't1'], ['c2', 't2'], ['c3', 't1']])
  const cases: readonly (readonly [string, Partial<ItemAsked>, readonly Ordered[], readonly Reading[], Gap | null])[] = [
    ['nobody was ordered', {}, [], [], unread],
    ['its reader has not reported', {}, [orderedFor(slice)], [], { kind: 'waits', item: 'S1', stage: 'slice', names: ['R1'] }],
    ['read as it is', {}, [orderedFor(slice)], [read], null],
    ['one commit more', { tips: ['t2'] }, [orderedFor(slice)], [read], changed],
    ['the same content made anew', { tips: [trees.get('c3') ?? ''] }, [orderedFor(slice)], [read], null],
    ['another item was read', {}, [orderedFor(stageOf('slice', 'S2', ['R1']))], [read], unread],
    ['its fix was read by its finder', { tips: ['t2'] }, [orderedFor(slice)], [read, again(slice, 'c2')], null],
    // Behind a landing whoever found the fault answers, whatever that reader read, and alone also at the high tier.
    ['a repair read by a reader of the whole', { tips: ['t2'], isRepair: true, needed: 2, isUsed: true }, [orderedFor(whole)], [again(whole, 'c2')], null],
    ['a repair nobody read', { tips: ['t2'], isRepair: true }, [orderedFor(slice)], [read], changed],
    ['a repair nobody read, where one of two had read the item', { tips: ['t2'], isRepair: true, needed: 2 }, [orderedFor(slice)], [read], changed],
    ['a repair changed since', { tips: ['t2'], isRepair: true }, [orderedFor(whole)], [again(whole, 'c1')], changed],
    ['the second of two readers was not ordered', { needed: 2 }, [orderedFor(slice)], [read], unread],
    [
      'the second of two readers has not reported',
      { needed: 2 },
      [orderedFor(two)],
      [readingOf(two, 'R1', 'c1')],
      { kind: 'waits', item: 'S1', stage: 'slice', names: ['R2'] },
    ],
    ['nobody used it', { isUsed: true }, [orderedFor(slice)], [read], { kind: 'unread', item: 'S1', stage: 'exercise' }],
    ['read and used', { isUsed: true }, [orderedFor(slice), orderedFor(use)], [read, readingOf(use, 'U1', 'c1')], null],
    // What landed at `quick`, once the level was raised, and what landed at a level that had it read.
    ['landed unread', { tips: null }, [], [], unread],
    ['landed, and read before', { tips: null }, [orderedFor(slice)], [read], null],
    ['the level asks for nobody', { needed: 0 }, [], [], null],
  ]
  for (const [name, asked, ordered, readings, gap] of cases) {
    const item: ItemAsked = { item: 'S1', tips: ['t1'], trees, isRepair: false, needed: 1, isUsed: false, ...asked }
    expect([name, findGap(item, { readings, ordered })]).toEqual([name, gap])
  }
  // Nobody has to read the merge and the steps of a landing, and who read there read all below them.
  expect(tipsOf(['l2', 'l1', 'c1', 'c0'], ['l1', 'l2'])).toEqual(['l2', 'l1', 'c1'])
  expect(tipsOf(['c2', 'l1', 'c1'], ['l1'])).toEqual(['c2'])
})

test('a stage counts once each of its readers has reported, and at a higher level only where one asked for the intent', () => {
  const stage = stageOf('whole', null, ['R1', 'R2'])
  const [one, two] = [readingOf(stage, 'R1', 'c1'), readingOf(stage, 'R2', 'c1')]
  const waits = { gap: { kind: 'waits', item: null, stage: 'whole', names: ['R2'] } }
  const unread = { gap: { kind: 'unread', item: null, stage: 'whole' } }
  const needs = ['review-intent', 'review-words']
  const cases: readonly (readonly [string, readonly string[], string, readonly Reading[], object])[] = [
    ['one is missing', ['review-words'], 'review-words', [one], waits],
    ['both reported', ['review-words'], 'review-words', [one, two], { read: stage }],
    ['it ran at a lower level', needs, 'review-words', [one, two], unread],
    ['it ran at this level', needs, 'review-intent', [one, two], { read: stage }],
  ]
  for (const [name, jobs, job, readings, expected] of cases) {
    expect([name, findStage('whole', jobs, { ordered: [orderedFor(stage, job)], readings })]).toEqual([name, expected])
  }
})
