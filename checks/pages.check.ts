// Holds the header of each command page. Claude Code ignores a key it does not know and a header it cannot read, and
// its validation passes both (docs/platform.md, D51), so a slip would put the page's description into every
// conversation in silence.
//
// Run from the repository's root: node --test "checks/**/*.check.ts"

import assert from 'node:assert/strict'
import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { test } from 'node:test'
import { readHeader } from './header.ts'

const skills = join(import.meta.dirname, '../skills')

for (const folder of readdirSync(skills)) {
  test(`skills/${folder}/SKILL.md has a header that keeps it out of a plain conversation`, () => {
    const header = readHeader(readFileSync(join(skills, folder, 'SKILL.md'), 'utf8'))
    assert.equal(header.get('disable-model-invocation'), 'true')
    assert.equal(header.get('name'), folder)
  })
}
