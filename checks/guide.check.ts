// Holds each guide page and the start page to its size, since every agent that gets a page pays for its length, and each
// checklist to the one form the program reads, since a file it cannot read falls out of an order.

import assert from 'node:assert/strict'
import { globSync, readFileSync } from 'node:fs'
import { test } from 'node:test'
import { isReadable } from '../mod/core/globs.ts'

const root = new URL('../', import.meta.url)

/**
 * The most bytes a page may have where its size was decided. The coordinator pays for the two of `guide/` in each conversation,
 * and the readers of a large work found more by a few plain lines than by a long page.
 *
 * Of the start page Claude Code puts the first 5,000 tokens back behind a compaction (https://code.claude.com/docs/en/skills),
 * and what orchestra says there counts on it. A token was measured at about 3.05 bytes of these pages, so the bound leaves some
 * 1,200 bytes for the request, which stands in the page.
 */
const ceilings: Record<string, number> = {
  'guide/asking.md': 3000,
  'guide/coordinator.md': 13_499,
  'jobs/review-large.md': 3000,
  'skills/start/SKILL.md': 14_000,
}

/** The size of every other page in bytes. A page may outgrow its figure by a tenth. */
const pageSizes: Record<string, number> = {
  'guide/code.md': 1910,
  'guide/dependency-fault.md': 1676,
  'guide/ending.md': 4983,
  'guide/goals.md': 1890,
  'guide/look.md': 2267,
  'guide/measure.md': 850,
  'guide/method.md': 1428,
  'guide/other-work.md': 2120,
  'guide/own-change.md': 1320,
  'guide/planning.md': 8837,
  'guide/research.md': 1305,
  'guide/review.md': 4566,
  'guide/traps.md': 2219,
  'guide/waiting.md': 8100,
  'guide/writing.md': 1183,
}

const pages = globSync(['guide/**/*.md', 'jobs/review-large.md', 'skills/start/SKILL.md'], { cwd: root })
  .map((path) => path.replaceAll('\\', '/'))
  .sort()

test('each guide page and the start page keep to their size', () => {
  assert.deepEqual(pages, [...Object.keys(ceilings), ...Object.keys(pageSizes)].sort())
  const grown = pages
    .map((path) => ({
      path,
      bytes: readFileSync(new URL(path, root)).byteLength,
      most: ceilings[path] ?? Math.floor((pageSizes[path] ?? 0) * 1.1),
    }))
    .filter(({ bytes, most }) => bytes > most)
  assert.deepEqual(grown, [])
})

/** Each checklist with the readers who hold it, its header field `perspective`. */
const checklists: Record<string, string> = {
  accessibility: 'proof, exercise',
  conformance: 'intent',
  contract: 'code',
  cost: 'proof',
  data: 'code',
  essential: 'intent',
  estimate: 'plan',
  logic: 'code',
  operations: 'proof',
  practice: 'intent',
  security: 'code',
  sources: 'proof',
  tests: 'proof',
  words: 'words',
}

/** The words the program knows in `applies` in place of globs. Its own list stands in a module Node's types cannot read. */
const appliesWords = ['always', 'declared', 'on-request', 'research', 'face']

/** Whether `applies` is one of the words, or a list of globs the program reads, of which one at least is not behind `!`. */
function isKnown(applies: string): boolean {
  if (!applies.startsWith('[')) return appliesWords.includes(applies)
  const globs = JSON.parse(applies) as string[]
  return globs.every(isReadable) && globs.some((glob) => !glob.startsWith('!'))
}

test('the fourteen checklists stand, each in the one form', () => {
  const files = globSync('checklists/**/*.*', { cwd: root }).map((path) => path.replaceAll('\\', '/'))
  assert.deepEqual(
    files.sort(),
    Object.keys(checklists).map((name) => `checklists/${name}.md`),
  )
  for (const [name, perspective] of Object.entries(checklists)) {
    const text = readFileSync(new URL(`checklists/${name}.md`, root), 'utf8').replaceAll('\r\n', '\n')
    const [head = '', body = ''] = text.split(`\nperspective: [${perspective}]\n---\n\n# ${name}\n\n`)
    const applies = /^---\napplies: (.+)$/.exec(head)?.[1] ?? ''
    assert.ok(isKnown(applies), `${name}: its header is of the form`)
    // One line for each question, item or paragraph, whose further lines are joined to it.
    const lines = body
      .trimEnd()
      .replaceAll(/(?<!\n)\n(?=[^\n\d-])/g, ' ')
      .split(/\n+/)
    assert.match(lines[0] ?? '', /\?$/, `${name}: a question stands below its name`)
    const items = lines.filter((line) => /^\d/.test(line))
    assert.ok(items.length > 0, `${name}: it has items`)
    for (const [at, item] of items.entries()) {
      assert.match(item, new RegExp(`^${String(at + 1)}\\. .* \\([A-Z]+\\d+\\)$`), `${name}: numbered, with a statement's id`)
    }
    const last = lines.at(-1) ?? ''
    const owners = Array.from(last.matchAll(/`([^`]+)`/g), ([, owner = '']) => owner)
    assert.ok(last.startsWith('Not its business: ') && owners.length > 0, `${name}: its last line names other checklists`)
    assert.deepEqual(
      owners.filter((owner) => !(owner in checklists)),
      [],
      `${name}: each of them stands`,
    )
  }
})
