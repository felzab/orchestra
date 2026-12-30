// Holds the header of each command page, docs/commands.md to what the headers say, the lines by which the program knows what
// an agent was sent out for, and the forms for issues to the fields that orchestra's link fills in. Claude Code ignores a key
// it does not know and a header it cannot read, and its validation passes both (docs/platform.md, D51), so a slip would put
// the page's description into every conversation in silence.
//
// After a change of a command page's header: node --test --test-update-snapshots checks/pages.check.ts

import assert from 'node:assert/strict'
import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { test } from 'node:test'
import { errandLines, notOpenedLine } from '../mod/core/check.ts'
import { issueTexts } from '../mod/text/issue.ts'

const root = join(import.meta.dirname, '..')
const folders = readdirSync(join(root, 'skills'))

/**
 * The header's entries. Node reads no YAML, so this takes one form of it, a plain value on the line of its key, and
 * throws on any other: what it refuses may be YAML, and what it takes is.
 */
function readHeader(folder: string): Map<string, string> {
  const page = readFileSync(join(root, 'skills', folder, 'SKILL.md'), 'utf8').replaceAll('\r\n', '\n')
  const header = /^---\n(.*?)\n---\n/s.exec(page)?.[1]
  assert.ok(header !== undefined, 'the page opens with a header between two lines of ---')
  const entries = header.split('\n').map((line): [string, string] => {
    const [, key, value] = /^([a-z][a-zA-Z-]*): ([^\s[\]{}>|*&!%@`'"#,?:-].*)$/.exec(line) ?? []
    assert.ok(key !== undefined && value !== undefined && !/:(\s|$)|\s#|\s$/.test(value), `cannot read: ${line}`)
    return [key, value]
  })
  assert.equal(new Set(entries.map(([key]) => key)).size, entries.length, 'no key stands twice')
  return new Map(entries)
}

for (const folder of folders) {
  test(`skills/${folder}/SKILL.md has a header that keeps it out of a plain conversation`, () => {
    const header = readHeader(folder)
    assert.equal(header.get('disable-model-invocation'), 'true')
    assert.equal(header.get('name'), folder)
  })
}

test('docs/commands.md is what the headers of the command pages say', (t) => {
  const rows = folders.map((folder) => `| \`/orchestra:${folder}\` | ${readHeader(folder).get('description') ?? ''} |`)
  const page = [
    '<!-- Written from the headers in skills/ by checks/pages.check.ts: change those and never this page. -->',
    '# The commands',
    'What you can type. [Your first task](start.md) shows when each of them helps, and\n' +
      '[the page on the files](state.md#where-orchestra-does-not-load) why one may answer that orchestra did not load.',
    ['| Command | What it does |', '| --- | --- |', ...rows].join('\n'),
  ]
  // The text is whole as it stands; by itself the runner would write it as one JSON string.
  t.assert.fileSnapshot(`${page.join('\n\n')}\n`, join(root, 'docs/commands.md'), { serializers: [(text: string) => text] })
})

// With other words there an agent sent out for one thing alone would count as one that has looked at all of the work.
for (const page of ['skills/start/SKILL.md', 'agents/check.md']) {
  test(`${page} has each line by which the program knows what an agent was sent out for`, () => {
    const text = readFileSync(join(root, page), 'utf8')
    assert.deepEqual(Object.values(errandLines).filter((line) => !text.includes(line)), [])
  })
}

test('agents/check.md asks for the line by which the program knows what nobody has opened', () => {
  assert.ok(readFileSync(join(root, 'agents/check.md'), 'utf8').includes(`"${notOpenedLine} none"`))
})

// GitHub says nothing of a field its form does not have, so a text would arrive without that part.
for (const form of ['report', 'question', 'wish']) {
  test(`the form ${form}.yml has the fields that a link of orchestra's fills in, and no other`, () => {
    const text = readFileSync(join(root, `.github/ISSUE_TEMPLATE/${form}.yml`), 'utf8')
    const fields = [...text.matchAll(/^ {4}id: (.+)\n {4}attributes:\n {6}label: (.+)$/gm)].map(([, id, label]) => [id, label])
    const { signature, ...ofAll } = issueTexts.fields
    assert.deepEqual(Object.fromEntries(fields), form === 'report' ? { ...ofAll, signature } : ofAll)
  })
}
