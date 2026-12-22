// The way out of a synced folder.
import { expect, test } from 'claude-code/testing'
import { wayOut } from '../mod/core/way-out.ts'

test('the copy bears the name of the folder, and the next number where that is taken in any case', () => {
  const projects = '/home/ada/Projects'
  for (const [folder, taken, copyTo] of [
    ['/drive/Book', [], `${projects}/Book`],
    ['/drive/Mein Büchlein', ['Mein Büchlein'], `${projects}/Mein Büchlein-2`],
    // A Mac takes an accent as one sign and as a sign of its own for one name.
    ['/drive/Büchlein', ['Bu\u0308chlein'], `${projects}/Büchlein-2`],
    ['C:/Drive/Book', ['book', 'Book-2', 'Book-4'], `${projects}/Book-3`],
    ['G:/', ['a'], null],
  ] as const) {
    expect([folder, wayOut({ folder, projects, taken })]).toEqual([folder, { copyTo }])
  }
})
