// Holds each guide page to its size, since every agent that gets a page pays for its length.

import assert from 'node:assert/strict'
import { globSync, readFileSync } from 'node:fs'
import { test } from 'node:test'

const root = new URL('../', import.meta.url)

/** The most bytes a page may have where its size was decided: the coordinator pays for these two in each conversation. */
const ceilings: Record<string, number> = {
  'guide/asking.md': 3000,
  'guide/coordinator.md': 13_499,
}

/** The size of every other page in bytes. A page may outgrow its figure by a tenth. */
const pageSizes: Record<string, number> = {
  'guide/code.md': 1910,
  'guide/dependency-fault.md': 1676,
  'guide/ending.md': 7272,
  'guide/goals.md': 1890,
  'guide/method.md': 1224,
  'guide/own-change.md': 1147,
  'guide/planning.md': 8500,
  'guide/review.md': 8500,
  'guide/traps.md': 1914,
  'guide/writing.md': 1183,
}

const pages = globSync('guide/**/*.md', { cwd: root })
  .map((path) => path.replaceAll('\\', '/'))
  .sort()

test('each guide page keeps to its size', () => {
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
