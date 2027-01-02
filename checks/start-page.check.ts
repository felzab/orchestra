// Holds the start page to a size, since Claude Code keeps only its first part behind a compaction.

import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { test } from 'node:test'

test('the start page has at most 12,000 bytes', () => {
  // Claude Code puts its first 5,000 tokens back behind a compaction (https://code.claude.com/docs/en/skills), and what
  // orchestra says there counts on it. A token was measured at about 3.05 bytes of these pages, some 15,200 in all. The
  // request stands at the page's end, so a long one is cut and not the page, and the work's own file holds it whole.
  const bytes = readFileSync(join(import.meta.dirname, '..', 'skills/start/SKILL.md')).byteLength
  assert.ok(bytes <= 12_000, `it has ${String(bytes)}`)
})
