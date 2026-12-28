// How many lines were changed.
import { expect, test } from 'claude-code/testing'
import { countLines } from '../mod/core/changed-lines.ts'

test('the lines git counts are added up, and a binary file has none', () => {
  expect(countLines('2\t1\ta.txt\n-\t-\tb.bin\n1\t0\tc.txt\n')).toBe(4)
})
