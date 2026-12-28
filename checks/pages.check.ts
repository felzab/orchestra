// Holds the header of each command page, docs/commands.md to what the pages and the registry say, and the forms for issues
// to the fields that orchestra's link fills in. Claude Code ignores
// a key it does not know and a header it cannot read, and its validation passes both (docs/platform.md, D51), so a slip
// would put the page's description into every conversation in silence.
//
// After a change of a command page's header or of an operation:
// node --test --test-update-snapshots checks/pages.check.ts

import assert from 'node:assert/strict'
import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { test } from 'node:test'
import { commandsPage } from './commands-page.ts'
import { readHeader } from './header.ts'
import { issueTexts } from '../mod/text/issue.ts'

const skills = join(import.meta.dirname, '../skills')

for (const folder of readdirSync(skills)) {
  test(`skills/${folder}/SKILL.md has a header that keeps it out of a plain conversation`, () => {
    const header = readHeader(readFileSync(join(skills, folder, 'SKILL.md'), 'utf8'))
    assert.equal(header.get('disable-model-invocation'), 'true')
    assert.equal(header.get('name'), folder)
  })
}

test('docs/commands.md is what the command pages and the registry say', (t) => {
  // The text is whole as it stands; by itself the runner would write it as one JSON string.
  t.assert.fileSnapshot(commandsPage(), join(import.meta.dirname, '../docs/commands.md'), {
    serializers: [(text: string) => text],
  })
})

// GitHub says nothing of a field its form does not have, so a text would arrive without that part.
for (const form of ['report', 'question', 'wish']) {
  test(`the form ${form}.yml has the fields that a link of orchestra's fills in, and no other`, () => {
    const text = readFileSync(join(import.meta.dirname, `../.github/ISSUE_TEMPLATE/${form}.yml`), 'utf8')
    const fields = [...text.matchAll(/^ {4}id: (.+)\n {4}attributes:\n {6}label: (.+)$/gm)].map(([, id, label]) => [id, label])
    const { signature, ...ofAll } = issueTexts.headings
    assert.deepEqual(Object.fromEntries(fields), form === 'report' ? { ...ofAll, signature } : ofAll)
  })
}
