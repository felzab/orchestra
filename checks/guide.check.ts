// Holds the ids of the rules agents work by, so that no page sends an agent to a rule that is not there, and holds
// each guide page to its size, since every agent that gets a page pays for its length.
//
// Run from the repository's root, with Node 22.18 or later: node --test "checks/**/*.check.ts"

import assert from 'node:assert/strict'
import { globSync, readFileSync } from 'node:fs'
import { test } from 'node:test'

const root = new URL('../', import.meta.url)

/** The size of each guide page in bytes. A page may outgrow its figure by a tenth. */
const pageSizes: Record<string, number> = {
  'guide/code.md': 1910,
  'guide/coordinator.md': 4778,
  'guide/dependency-fault.md': 1676,
  'guide/goals.md': 1890,
  'guide/method.md': 1224,
  'guide/traps.md': 934,
  'guide/writing.md': 1183,
}

/** The files that match, from the root and with forward slashes. A folder that is not there gives none. */
const find = (pattern: string) =>
  // Claude Code keeps whole checkouts of other branches in this folder.
  globSync(pattern, { cwd: root, exclude: ['.claude/worktrees'] })
    .map((path) => path.replaceAll('\\', '/'))
    .sort()

const pages = find('{guide,agents,skills,.claude,jobs,checklists}/**/*.md').map((path) => ({
  path,
  text: readFileSync(new URL(path, root), 'utf8'),
}))

// A statement opens its paragraph with its id in bold and a dot, as in `**G2 · Less.**`.
const definitions = pages.flatMap(({ path, text }) =>
  [...text.matchAll(/^\*\*((?:FL|[GCWMKTP])\d+) · /gm)].map(([, id = '']) => ({ id, path })),
)

test('each cited id is defined', (t) => {
  const defined = new Set(definitions.map(({ id }) => id))
  t.diagnostic(`${String(definitions.filter(({ path }) => path.startsWith('guide/')).length)} ids defined in guide/`)
  const lost = pages.flatMap(({ path, text }) =>
    [...text.matchAll(/\b(?:FL|[GCWMKTP])\d+\b/g)]
      .filter(([id]) => !defined.has(id))
      .map(([id]) => `${path} cites ${id}`),
  )
  assert.deepEqual(lost, [])
})

test('no id is defined twice', () => {
  const twice = definitions.filter((one) => definitions.some((other) => other !== one && other.id === one.id))
  assert.deepEqual(twice, [])
})

test('each guide page keeps to its size', () => {
  const guide = pages.filter(({ path }) => path.startsWith('guide/'))
  assert.deepEqual(
    guide.map(({ path }) => path),
    Object.keys(pageSizes),
  )
  const grown = guide
    .map(({ path, text }) => ({ path, bytes: Buffer.byteLength(text), most: Math.floor((pageSizes[path] ?? 0) * 1.1) }))
    .filter(({ bytes, most }) => bytes > most)
  assert.deepEqual(grown, [])
})

test("each checklist's file name is in lower-case kebab-case", () => {
  const wrong = find('checklists/**/*.md').filter((path) => !/^checklists\/[a-z]+(-[a-z]+)*\.md$/.test(path))
  assert.deepEqual(wrong, [])
})
