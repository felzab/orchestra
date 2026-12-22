// What setting up git takes in a folder.
import { expect, test } from 'claude-code/testing'
import { sizeNote } from '../mod/io/folder-size.ts'

test('no folder is called large yet', () => {
  expect(sizeNote({ bytes: 9_000_000_000, isCut: true, free: 10_000_000_000 })).toBeNull()
})
