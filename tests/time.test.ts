import { expect, test } from 'claude-code/testing'
import { timeAt } from '../mod/core/time.ts'
import { at } from './caller.ts'

test('a time bears the offset of the clock it is read on, to the minute and with its sign', () => {
  const moment = Date.UTC(2026, 0, 2, 3, 4, 5)
  expect([0, 60, 330, -300, -210].map((offset) => timeAt(moment, offset))).toEqual([
    at,
    '2026-01-02T04:04:05+01:00',
    '2026-01-02T08:34:05+05:30',
    '2026-01-01T22:04:05-05:00',
    '2026-01-01T23:34:05-03:30',
  ])
})
