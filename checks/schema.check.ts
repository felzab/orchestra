// Holds two pages to what the mod writes and reads: docs/state.md to the list of the files and with the examples a person
// mends a damaged one by, and docs/configuration.md to the settings.

import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { configSchema } from '../mod/core/config.ts'
import { cacheFiles, dataFiles } from '../mod/core/files.ts'
import { allowedBy, findMisfit } from '../mod/core/json-schema.ts'
import { fileSchemas } from '../mod/core/records.ts'
import type { JsonValue, Schema } from '../mod/core/types.ts'
import { groupHeadings } from '../mod/text/config-setup.ts'

const read = (path: string) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8').replaceAll('\r\n', '\n')
const statePage = read('docs/state.md')

/** The text under a heading, down to the next one of its level or above. Without the heading it is empty. */
function under(page: string, heading: string): string {
  const [level = ''] = /^#+/.exec(heading) ?? []
  const [, text = ''] = `\n${page}`.split(`\n${heading}\n`)
  return text.split(new RegExp(`^#{1,${String(level.length)}} `, 'm'))[0] ?? ''
}

/** What stands between backticks. */
const codeIn = (cell = '') => [...cell.matchAll(/`([^`]+)`/g)].map(([, code = '']) => code)

/** The rows of each table there whose first cell is one name in backticks, as their cells. */
const rowsIn = (text: string) =>
  text
    .split('\n')
    .filter((line) => /^\| `[^`]+` \|/.test(line))
    .map((line) => line.split(/(?<!\\)\|/).map((cell) => cell.trim()))
    .map(([, name, ...cells]) => ({ name: codeIn(name)[0] ?? '', cells }))

const namesIn = (text: string) => rowsIn(text).map(({ name }) => name)

test('docs/state.md lists the files the mod has, each once', () => {
  assert.deepEqual(namesIn(under(statePage, '## Under the data root')).sort(), [...dataFiles].sort())
  assert.deepEqual(namesIn(under(statePage, '## Under the cache root')).sort(), [...cacheFiles].sort())
})

test('each example in docs/state.md and docs/configuration.md is one the mod can read', () => {
  const examples = (text: string) =>
    [...text.matchAll(/^( *)```json\n(.*?)^ *```$/gms)].map(([, , example = '']) => example)
  // Without the names an example the search misses would pass.
  const found = [
    { schema: fileSchemas['held/<workspace>.json'], under: '### The file in `held/` is damaged' },
    { schema: configSchema, under: '### `my-settings.json` is damaged' },
    { schema: fileSchemas['<work>/work.json'], under: '### `work.json` is damaged' },
  ].map(({ schema, under: heading }) => ({ schema, heading, shown: examples(under(statePage, heading)) }))
  assert.deepEqual(found.map(({ shown }) => shown.length), [1, 1, 1])
  const settings = { schema: configSchema, heading: 'docs/configuration.md', shown: examples(read('docs/configuration.md')) }
  assert.notEqual(settings.shown.length, 0)
  for (const { schema = {}, heading, shown } of [...found, settings]) {
    for (const example of shown) assert.equal(findMisfit(schema, JSON.parse(example) as JsonValue), null, heading)
  }
})

test('docs/configuration.md shows the settings under the headings of the set-up, each with the same entries', () => {
  const settings = under(read('docs/configuration.md'), '## The settings')
  const headings = [...settings.matchAll(/^### (.+)$/gm)].map(([, heading = '']) => heading)
  const onPage = headings.map((heading) => [heading, namesIn(under(settings, `### ${heading}`))])
  const inSetUp = Object.entries(groupHeadings).map(([group, heading]) => [
    heading,
    Object.entries(configSchema.properties)
      .filter(([, entry]) => entry['x-group'] === group)
      .map(([name]) => name),
  ])
  assert.deepEqual(onPage, inSetUp)
})

test('docs/configuration.md gives each setting with its values, its default and whose it is', () => {
  // A default that is no value, such as "the repository's default branch", stands without backticks.
  const onPage = rowsIn(read('docs/configuration.md')).map(({ name, cells: [, values = '', standard, owner] }) => ({
    name,
    words: codeIn(values).filter((word) => !word.includes('<')),
    range: values.startsWith('a whole number') ? values : null,
    standard: codeIn(standard).join() || null,
    owner: codeIn(owner).join(),
  }))
  const inSchema = Object.entries<Schema & { readonly 'x-owner': string }>(configSchema.properties).map(
    ([name, { default: value = null, 'x-owner': owner, ...schema }]) => ({
      name,
      words: schema.type === 'boolean' ? ['true', 'false'] : (schema.enum ?? []).map(String),
      range: schema.type === 'integer' ? allowedBy(schema) : null,
      standard: typeof value === 'string' || value === null ? value : JSON.stringify(value),
      owner,
    }),
  )
  assert.deepEqual(onPage, inSchema)
})
