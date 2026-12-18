// Holds `docs/platform.md` complete, so that nothing is built on a trial nobody made.
//
// Run from the repository's root, with Node 22.18 or later: node --test "checks/**/*.check.ts"
// Read the count of tests as well as the exit code: Node exits 0 where the pattern matches no file, so a
// renamed folder or check would read green.

import assert from 'node:assert/strict'
import { existsSync, readFileSync } from 'node:fs'
import { test } from 'node:test'

const page = readFileSync(new URL('../docs/platform.md', import.meta.url), 'utf8')
const columns = 7

/** The numbers from `first` to `last` as drive ids. */
const drives = (first: number, last: number) =>
  Array.from({ length: last - first + 1 }, (_, k) => `D${String(first + k)}`)

const standing = [
  ...drives(1, 36),
  ...drives(38, 46),
  ...drives(50, 53),
  ...drives(60, 61),
  ...drives(63, 64),
  ...drives(70, 85),
  ...drives(87, 88),
  'D91',
]
// What is not tried yet says so in one of three clauses, each in the named drives alone.
const mayWait: (string | undefined)[] = ['D76', 'D80']
const moved = ['D13', 'D32', 'D36', 'D38', 'D39', 'D44', 'D71', 'D72', 'D75', 'D87']
const notMade = ['D13', 'D74', 'D85']
// Of these no part is tried yet, so the clause stands in the verdict's place. In any other drive it would hide that
// the verdict is missing.
const untried: (string | undefined)[] = ['D39', 'D72', 'D76']

const section = page.split(/^## /m).find((part) => /^The drives\r?\n/.test(part)) ?? ''
// A `\|` is a pipe inside a cell, as in a command.
const rows = section
  .split(/\r?\n/)
  .filter((line) => /^\| *D\d/.test(line))
  .map((line) =>
    line
      .trim()
      .slice(1)
      .replace(/\|$/, '')
      .split(/(?<!\\)\|/),
  )
  .map((cells) => cells.map((cell) => cell.trim()))

/** Each line from the table of the drives on, after the drive or the heading it belongs to. */
const lines: [place: string, line: string][] = []
let heading = ''
for (const line of page.slice(page.search(/^## The drives\r?$/m)).split(/\r?\n/)) {
  heading = /^#+ (.*)/.exec(line)?.[1] ?? heading
  lines.push([/^\| *(D\d+)/.exec(line)?.[1] ?? heading, line])
}

test('each standing drive has one row, in order', () => {
  assert.deepEqual(
    rows.map(([id]) => id),
    standing,
  )
})

test('no row has an empty cell or a bare pipe', () => {
  // A row of more cells holds a bare pipe, and GitHub then drops its last cells, the verdict first.
  const open = rows.filter((cells) => cells.length !== columns || cells.some((cell) => !/[\p{L}\p{N}]/u.test(cell)))
  assert.deepEqual(
    open.map(([id]) => id),
    [],
  )
})

test('only the drives that may wait do', () => {
  // The claim, the second cell, may speak of waiting. In every other cell these words mean a part not yet
  // tried, so a wait that was seen is worded another way, such as "is held until".
  const waiting = rows.filter(
    ([id, , ...told]) => !mayWait.includes(id) && told.some((cell) => /\bwait(s|ing)? (for|until)\b/i.test(cell)),
  )
  assert.deepEqual(
    waiting.map(([id]) => id),
    [],
  )
})

test('a part is moved or not made only where it may be, and says more than the clause', () => {
  const clauses: [RegExp, string[]][] = [
    [/\bmoved to S5's sitting\b(: \S)?/i, moved],
    [/\bnot made, the fallback is in force\b(: \S)?/i, notMade],
  ]
  const wrong = lines.filter(([place, line]) =>
    clauses.some(([clause, may]) => {
      const found = clause.exec(line)
      return found && !(may.includes(place) && found[1])
    }),
  )
  assert.deepEqual(wrong, [])
})

test('each verdict is one of the three, or is open where it may be', () => {
  // A refuted part makes the whole row refuted. "refuted" needs its fallback, which the page opens with "in
  // force", and "not drivable" its reason.
  const verdict = /^(holds\b(?!.*\brefuted\b)|refuted\b.*\bin force\b|not drivable\b[^:]*: \S)/i
  const wrong = rows.filter((cells) => {
    const last = cells.at(-1) ?? ''
    const isOpen = untried.includes(cells[0]) && /^(waits for|moved to S5's sitting:) \w/i.test(last)
    return !verdict.test(last) && !isOpen
  })
  assert.deepEqual(
    wrong.map(([id]) => id),
    [],
  )
})

test('no place on the page is marked as still to be filled', () => {
  assert.deepEqual(
    page.split(/\r?\n/).filter((line) => /to be filled/i.test(line)),
    [],
  )
})

test('the verdict on the runtime is written', () => {
  assert.match(page, /^\*\*The runtime:\*\* (stands|stands with a fallback|fails)\r?$/m)
})

test('each link within the page and into the tree leads somewhere', () => {
  // GitHub's own way from a heading to its anchor.
  const anchor = (heading: string) =>
    '#' +
    heading
      .trim()
      .toLowerCase()
      .replace(/[^\p{L}\p{N}\s_-]/gu, '')
      .replace(/\s/g, '-')
  const anchors = new Set([...page.matchAll(/^#+ (.*)$/gm)].map(([, heading = '']) => anchor(heading)))
  const targets = [...page.matchAll(/\]\((?!https?:)([^)]+)\)/g)].map(([, target = '']) => target)
  const lost = targets.filter((target) =>
    target.startsWith('#') ? !anchors.has(target) : !existsSync(new URL(target, new URL('../docs/', import.meta.url))),
  )
  assert.deepEqual(lost, [])
})
