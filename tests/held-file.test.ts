// The file that another program holds, as git names it.
import { expect, test } from 'claude-code/testing'
import { heldFileIn } from '../mod/io/held-file.ts'

test('no held file is found yet', () => {
  expect(heldFileIn('error: open("a.txt"): Permission denied')).toBeNull()
})
