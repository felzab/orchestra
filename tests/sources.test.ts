import { expect, test } from 'claude-code/testing'
import type { Ruling } from '../mod/core/records.ts'
import { standingRulings } from '../mod/core/sources.ts'

const at = '2026-01-02T03:04:05+01:00'

test('a widened ruling counts under each of its numbers, and one replaced by another answer or withdrawn under none', () => {
  const ruling = (number: number, answer: string, given: Partial<Ruling> = {}): Ruling => ({
    ...{ number, at, session: 'shop-1', question: null, options: [], recommended: null, answer },
    ...{ reach: 'session', source: 'chat', withdraws: null, sets: null, note: null, replaces: null },
    ...given,
  })
  const numbersOf = (...rulings: readonly Ruling[]) =>
    standingRulings(rulings).map((one) => [one.ruling.number, one.numbers])
  const widened = [ruling(1, 'Red'), ruling(2, 'Big'), ruling(3, 'Red', { replaces: 1, reach: 'work' })]
  expect(numbersOf(...widened)).toEqual([
    [2, [2]],
    [3, [1, 3]],
  ])
  // By either number the whole ruling is meant.
  expect(numbersOf(...widened, ruling(4, 'Blue', { replaces: 1 }))).toEqual([
    [2, [2]],
    [4, [4]],
  ])
  expect(numbersOf(...widened, ruling(4, 'No colour after all.', { withdraws: 3 }))).toEqual([
    [2, [2]],
    [4, [4]],
  ])
})
