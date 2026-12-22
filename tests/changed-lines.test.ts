// How many lines were changed.
import { expect, test } from 'claude-code/testing'
import { countLines } from '../mod/core/changed-lines.ts'

test('the lines git counts and those of new files are added up, and a binary file has none', () => {
  for (const [numstat, newFiles, expected] of [
    ['1\t1\ta.txt\n', ['line\n'.repeat(400)], 402],
    ['2\t1\ta.txt\n-\t-\tb.bin\n', ['P\0\n\n'], 3],
    ['', ['one\ntwo', ''], 2],
  ] as const) {
    expect(countLines(numstat, newFiles)).toBe(expected)
  }
})
