// How many lines were changed.
import { expect, test } from 'claude-code/testing'
import { countLines } from '../mod/core/changed-lines.ts'

test('no line is counted yet', () => {
  expect(countLines('1\t2\ta.txt\n', ['one\ntwo\n'])).toBe(0)
})
