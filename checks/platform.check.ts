// Holds the table of drives in `docs/platform.md` complete, so that nothing is built on a trial nobody made.
//
// Run from the repository's root: node --test "checks/**/*.check.ts"
// Read the count of tests as well as the exit code: Node exits 0 where the pattern matches no file, so a
// renamed folder or check would read green.

import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'

const PAGE = new URL('../docs/platform.md', import.meta.url)
const COLUMNS = 7

/** The numbers from `first` to `last` as drive ids. */
const drives = (first: number, last: number) =>
  Array.from({ length: last - first + 1 }, (_, k) => `D${first + k}`)

const STANDING = [
  ...drives(1, 36),
  ...drives(38, 46),
  ...drives(50, 53),
  ...drives(60, 61),
  ...drives(63, 64),
  ...drives(70, 91),
]
const MAY_WAIT = ['D13', 'D70', 'D74', 'D76', 'D80', 'D86']

const section =
  readFileSync(PAGE, 'utf8')
    .split(/^## /m)
    .find((part) => /^The drives\r?\n/.test(part)) ?? ''
// A `\|` is a pipe inside a cell, as in a command.
const rows = section
  .split(/\r?\n/)
  .filter((line) => /^\| *D\d/.test(line))
  .map((line) => line.trim().slice(1).replace(/\|$/, '').split(/(?<!\\)\|/))
  .map((cells) => cells.map((cell) => cell.trim()))

test('each standing drive has one row, in order', () => {
  assert.deepEqual(rows.map(([id]) => id), STANDING)
})

test('no row has an empty cell', () => {
  // A row of more cells holds a bare pipe, and GitHub then drops its last cells, the verdict first.
  const open = rows.filter(
    (cells) => cells.length !== COLUMNS || cells.some((cell) => !/[\p{L}\p{N}]/u.test(cell)),
  )
  assert.deepEqual(open.map(([id]) => id), [])
})

test('only the drives that may wait do', () => {
  // The claim, the second cell, may speak of waiting; every other cell says what was done.
  const waiting = rows.filter(
    ([id, , ...told]) =>
      !MAY_WAIT.includes(id) && told.some((cell) => /\bwait(s|ing)? (for|until)\b/i.test(cell)),
  )
  assert.deepEqual(waiting.map(([id]) => id), [])
})
