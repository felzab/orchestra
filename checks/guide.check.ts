// Holds the start page and the pages of the guide to a size, since each conversation that reads a page pays for its length.

import assert from 'node:assert/strict'
import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { test } from 'node:test'

const root = join(import.meta.dirname, '..')
const bytesOf = (path: string) => readFileSync(join(root, path)).byteLength

test('the start page has at most 14,000 bytes', () => {
  // Claude Code puts its first 5,000 tokens back behind a compaction (https://code.claude.com/docs/en/skills), and what
  // orchestra says there counts on it. A token was measured at about 3.05 bytes of these pages, so the bound leaves some
  // 1,200 bytes for the request, which stands in the page.
  const bytes = bytesOf('skills/start/SKILL.md')
  assert.ok(bytes <= 14_000, `it has ${String(bytes)}`)
})

test('the guide has at most 18,000 bytes in all', () => {
  // About a tenth more than its eight pages had when the bound was set. One page may grow while another shrinks.
  const bytes = readdirSync(join(root, 'guide')).reduce((sum, name) => sum + bytesOf(join('guide', name)), 0)
  assert.ok(bytes <= 18_000, `it has ${String(bytes)}`)
})
