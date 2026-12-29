// Holds the start page to a size, since Claude Code keeps only its first part behind a compaction.

import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { test } from 'node:test'

test('the start page has at most 14,000 bytes', () => {
  // Claude Code puts its first 5,000 tokens back behind a compaction (https://code.claude.com/docs/en/skills), and what
  // orchestra says there counts on it. A token was measured at about 3.05 bytes of these pages, so the bound leaves some
  // 1,200 bytes for the request, which stands in the page.
  const bytes = readFileSync(join(import.meta.dirname, '..', 'skills/start/SKILL.md')).byteLength
  assert.ok(bytes <= 14_000, `it has ${String(bytes)}`)
})
