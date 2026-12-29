// What Git prints of a change, counted for the bounds of the check.
import { expect, test } from 'claude-code/testing'
import { changesIn } from '../mod/core/changed-lines.ts'

test('a change is counted by its lines, a moved file once, and a lock file and a workbook by no line', () => {
  const printed = [
    '10\t2\ttill.ts\0',
    '900\t800\tpnpm-lock.yaml\0',
    '3\t0\t\0old name.ts\0new name.ts\0',
    '-\t-\tsales.xlsx\0',
  ].join('')
  expect(changesIn(printed)).toEqual({ files: 4, lines: 15, hasUncounted: true })
  expect(changesIn('')).toEqual({ files: 0, lines: 0, hasUncounted: false })
})
