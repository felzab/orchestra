// Holds `docs/platform.md` complete, so that nothing is built on a trial nobody made.
//
// Run from the repository's root: node --test "checks/**/*.check.ts"
// Read the count of tests as well as the exit code: Node exits 0 where the pattern matches no file, so a
// renamed folder or check would read green.

import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'

const page = readFileSync(new URL('../docs/platform.md', import.meta.url), 'utf8')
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
// What is not tried yet says so in one of three clauses, each in the named drives alone.
const MAY_WAIT = ['D76', 'D80']
const MOVED = ['D13', 'D32', 'D36', 'D38', 'D39', 'D44', 'D71', 'D72', 'D75', 'D87']
const NOT_MADE = ['D13', 'D74', 'D85']
// Of these no part is tried yet, so the clause stands in the verdict's place. In any other drive it would hide that
// the verdict is missing.
const UNTRIED = ['D39', 'D72', 'D76']
// Given up before they were tried. They are named here, so that no other row escapes its trial by the word.
const MAY_BE_WITHDRAWN = ['D86', 'D89', 'D90']

const section = page.split(/^## /m).find((part) => /^The drives\r?\n/.test(part)) ?? ''
// A `\|` is a pipe inside a cell, as in a command.
const rows = section
  .split(/\r?\n/)
  .filter((line) => /^\| *D\d/.test(line))
  .map((line) => line.trim().slice(1).replace(/\|$/, '').split(/(?<!\\)\|/))
  .map((cells) => cells.map((cell) => cell.trim()))

/** Each line from the table of the drives on, after the drive or the heading it belongs to. */
const lines: [place: string, line: string][] = []
let heading = ''
for (const line of page.slice(page.search(/^## The drives\r?$/m)).split(/\r?\n/)) {
  heading = /^#+ (.*)/.exec(line)?.[1] ?? heading
  lines.push([/^\| *(D\d+)/.exec(line)?.[1] ?? heading, line])
}

/** Whether a row that may be withdrawn says so with its reason. */
const isWithdrawn = (cells: string[]) =>
  MAY_BE_WITHDRAWN.includes(cells[0]) && /^withdrawn\b\W+\w/.test(cells.at(-1) ?? '')

test('each standing drive has one row, in order', () => {
  assert.deepEqual(rows.map(([id]) => id), STANDING)
})

test('no row has an empty cell, but a withdrawn one', () => {
  // A row of more cells holds a bare pipe, and GitHub then drops its last cells, the verdict first.
  const open = rows.filter(
    (cells) =>
      cells.length !== COLUMNS ||
      (!isWithdrawn(cells) && cells.some((cell) => !/[\p{L}\p{N}]/u.test(cell))),
  )
  assert.deepEqual(open.map(([id]) => id), [])
})

test('only the drives that may wait do', () => {
  // The claim, the second cell, may speak of waiting. In every other cell these words mean a part not yet
  // tried, so a wait that was seen is worded another way, such as "is held until".
  const waiting = rows.filter(
    ([id, , ...told]) =>
      !MAY_WAIT.includes(id) && told.some((cell) => /\bwait(s|ing)? (for|until)\b/i.test(cell)),
  )
  assert.deepEqual(waiting.map(([id]) => id), [])
})

test('a part is moved or not made only where it may be, and with its reason', () => {
  const clauses: [RegExp, string[]][] = [
    [/\bmoved to S5's sitting\b(: \S)?/i, MOVED],
    [/\bnot made, the fallback is in force\b(: \S)?/i, NOT_MADE],
  ]
  const wrong = lines.filter(([place, line]) =>
    clauses.some(([clause, may]) => {
      const found = clause.exec(line)
      return found && !(may.includes(place) && found[1])
    }),
  )
  assert.deepEqual(wrong, [])
})

test('each verdict is one of the three, or is open or withdrawn where it may be', () => {
  // "refuted" needs its fallback behind it, and "not drivable" its reason.
  const verdict = /^(holds\b|(refuted|not drivable)\b\W+\w)/
  const wrong = rows.filter((cells) => {
    const last = cells.at(-1) ?? ''
    const isOpen = UNTRIED.includes(cells[0]) && /^(waits for|moved to S5's sitting:) \w/i.test(last)
    return !verdict.test(last) && !isOpen && !isWithdrawn(cells)
  })
  assert.deepEqual(wrong.map(([id]) => id), [])
})

test('no place on the page is marked as still to be filled', () => {
  assert.deepEqual(lines.filter(([, line]) => /to be filled/i.test(line)), [])
})
