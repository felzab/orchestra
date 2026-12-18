// Holds the header of each command page. Claude Code ignores a key it does not know and a header it cannot read, and
// its validation passes both (docs/platform.md, D51), so a slip would put the page's description into every
// conversation in silence.
//
// Run from the repository's root: node --test "checks/**/*.check.ts"

import assert from 'node:assert/strict'
import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { test } from 'node:test'

/**
 * The header's entries. Node reads no YAML, so this takes one form of it, a plain value on the line of its key, and
 * throws on any other: what it refuses may be YAML, and what it takes is.
 */
function readHeader(page: string): Map<string, string> {
  const header = /^---\n(.*?)\n---\n/s.exec(page.replaceAll('\r\n', '\n'))?.[1]
  assert.ok(header !== undefined, 'the page opens with a header between two lines of ---')
  const entries = header.split('\n').map((line): [string, string] => {
    const [, key, value] = /^([a-z][a-z-]*): ([^\s[\]{}>|*&!%@`'"#,?:-].*)$/.exec(line) ?? []
    assert.ok(key !== undefined && value !== undefined && !/:(\s|$)|\s#|\s$/.test(value), `cannot read: ${line}`)
    return [key, value]
  })
  assert.equal(new Set(entries.map(([key]) => key)).size, entries.length, 'no key stands twice')
  return new Map(entries)
}

const skills = join(import.meta.dirname, '../skills')

for (const folder of readdirSync(skills)) {
  void test(`skills/${folder}/SKILL.md has a header that keeps it out of a plain conversation`, () => {
    const header = readHeader(readFileSync(join(skills, folder, 'SKILL.md'), 'utf8'))
    assert.equal(header.get('disable-model-invocation'), 'true')
    assert.equal(header.get('name'), folder)
  })
}
