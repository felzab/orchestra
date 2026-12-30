// Holds that no file of the repository carries a character that nobody sees: Claude reads such words in a page as it reads
// the others, and a reviewer sees nothing.

import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'

const root = new URL('../', import.meta.url)
/** Soft hyphens, joiners and marks without a width, marks that turn the direction of writing, and Unicode's tag letters. */
const hidden = /[\u00AD\u061C\u180E\u200B-\u200F\u2028-\u202E\u2060-\u2069\uFEFF\u{E0000}-\u{E007F}]/u

test('no file holds a character that nobody sees', () => {
  // `-I` leaves out what is no text, such as a picture.
  const files = execFileSync('git', ['grep', '-Ilz', ''], { cwd: root, encoding: 'utf8' }).split('\0').slice(0, -1)
  const found = files.flatMap((path) =>
    readFileSync(new URL(path, root), 'utf8')
      .split('\n')
      .flatMap((line, index) => (hidden.test(line) ? [`${path}:${String(index + 1)}`] : [])),
  )
  assert.deepEqual(found, [])
})
