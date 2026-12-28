import { expect, test } from 'claude-code/testing'
import { changesIn } from '../mod/core/changed-lines.ts'

test('what Git prints of a change gives its paths, its lines and its size', () => {
  const printed = '2\t1\ta.txt\0-\t-\tb.bin\0' + '3\t0\t\0old name.txt\0new name.txt\0' + '90\t10\tpnpm-lock.yaml\0'
  expect(changesIn(printed)).toEqual({
    paths: ['a.txt', 'b.bin', 'new name.txt', 'old name.txt', 'pnpm-lock.yaml'],
    changedLines: 106,
    size: 6,
    hasUncounted: true,
  })
  expect(changesIn('')).toEqual({ paths: [], changedLines: 0, size: 0, hasUncounted: false })
})
