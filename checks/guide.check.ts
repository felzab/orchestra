// Holds each guide page to its size, since every agent that gets a page pays for its length.

import assert from 'node:assert/strict'
import { globSync, readFileSync } from 'node:fs'
import { test } from 'node:test'

const root = new URL('../', import.meta.url)

/** The size of each guide page in bytes. A page may outgrow its figure by a tenth. */
const pageSizes: Record<string, number> = {
  'guide/code.md': 1910,
  'guide/coordinator.md': 4846,
  'guide/dependency-fault.md': 1676,
  'guide/goals.md': 1890,
  'guide/method.md': 1224,
  'guide/traps.md': 1914,
  'guide/writing.md': 1183,
}

const pages = globSync('guide/**/*.md', { cwd: root })
  .map((path) => path.replaceAll('\\', '/'))
  .sort()

test('each guide page keeps to its size', () => {
  assert.deepEqual(pages, Object.keys(pageSizes))
  const grown = pages
    .map((path) => ({
      path,
      bytes: readFileSync(new URL(path, root)).byteLength,
      most: Math.floor((pageSizes[path] ?? 0) * 1.1),
    }))
    .filter(({ bytes, most }) => bytes > most)
  assert.deepEqual(grown, [])
})
