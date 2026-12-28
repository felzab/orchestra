// Holds each guide page and the start page to its size, since each conversation that reads a page pays for its length.

import assert from 'node:assert/strict'
import { globSync, readFileSync } from 'node:fs'
import { test } from 'node:test'

const root = new URL('../', import.meta.url)

const startPage = 'skills/start/SKILL.md'
/**
 * The most bytes the start page may have. Claude Code puts its first 5,000 tokens back behind a compaction
 * (https://code.claude.com/docs/en/skills), and what orchestra says there counts on it. A token was measured at about 3.05
 * bytes of these pages, so the bound leaves some 1,200 bytes for the request, which stands in the page.
 */
const mostOfStart = 14_000

/** The size of every other page in bytes. A page may outgrow its figure by a tenth. */
const pageSizes: Record<string, number> = {
  'guide/asking.md': 3239,
  'guide/dependency-fault.md': 1676,
  'guide/look.md': 2267,
  'guide/measure.md': 850,
  'guide/other-work.md': 2803,
  'guide/own-change.md': 807,
  'guide/research.md': 1305,
  'guide/waiting.md': 3157,
}

const pages = globSync(['guide/**/*.md', startPage], { cwd: root })
  .map((path) => path.replaceAll('\\', '/'))
  .sort()

test('each guide page and the start page keep to their size', () => {
  assert.deepEqual(pages, [startPage, ...Object.keys(pageSizes)].sort())
  const grown = pages
    .map((path) => ({
      path,
      bytes: readFileSync(new URL(path, root)).byteLength,
      most: path === startPage ? mostOfStart : Math.floor((pageSizes[path] ?? 0) * 1.1),
    }))
    .filter(({ bytes, most }) => bytes > most)
  assert.deepEqual(grown, [])
})
