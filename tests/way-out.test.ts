// The way out of a synced folder.
import { expect, test } from 'claude-code/testing'
import { wayOut } from '../mod/core/way-out.ts'

test('no copy is named yet', () => {
  const leaving = {
    folder: '/drive/shop',
    projects: '/home/ada/Projects',
    isSynced: false,
    taken: [],
    isWindows: false,
  }
  expect(wayOut(leaving)).toEqual({ copyTo: null, copyCommand: null })
})
