// Holds two pages to what the mod writes and reads: docs/state.md to the files of orchestra's own, since a person deletes and
// mends them by that page and `/orchestra:remove` goes by it, and docs/configuration.md to the settings.

import assert from 'node:assert/strict'
import { globSync, readFileSync } from 'node:fs'
import { test } from 'node:test'
import { findMisfit } from '../mod/core/schema.ts'
import { configSchema } from '../mod/core/settings.ts'
import type { JsonValue, Schema } from '../mod/core/types.ts'
import { fieldTexts } from '../mod/text/tools.ts'

const root = new URL('../', import.meta.url)
const read = (path: string) => readFileSync(new URL(path, root), 'utf8').replaceAll('\r\n', '\n')

/** The text under a heading of the second level, down to the next one. Without the heading it is empty. */
const under = (page: string, heading: string): string => (`\n${page}`.split(`\n## ${heading}\n`)[1] ?? '').split('\n## ')[0] ?? ''

/** What stands between backticks. */
const codeIn = (cell = '') => [...cell.matchAll(/`([^`]+)`/g)].map(([, code = '']) => code)

/** The rows of each table there whose first cell is one name in backticks, as their cells. */
const rowsIn = (text: string) =>
  text
    .split('\n')
    .filter((line) => /^\| `[^`]+` \|/.test(line))
    .map((line) => line.split(/(?<!\\)\|/).map((cell) => cell.trim()))
    .map(([, name, ...cells]) => ({ name: codeIn(name)[0] ?? '', cells }))

test('docs/state.md lists each file and folder that the mod keeps, once', () => {
  const namesIn = (paths: readonly string[], place: RegExp) =>
    paths.flatMap((path) => [...read(path).matchAll(place)].map(([, name = '']) => name))
  const kept = [
    ...namesIn(globSync('mod/**/*.ts', { cwd: root }), /\bdataFolder\(\$\)\}\/([\w.-]+\/?)/g),
    // Those of a work.
    ...namesIn(['mod/core/work.ts', 'mod/io/store.ts'], /\$\{folder\}\/([\w.-]+\/?)/g),
  ]
  const onPage = rowsIn(under(read('docs/state.md'), 'Where the files are')).map(({ name }) => name.replace('<name>/', ''))
  assert.deepEqual(onPage.sort(), [...new Set(kept.map((name) => name.replace(/^works$/, 'works/')))].sort())
})

test('each example in docs/configuration.md is one the mod can read', () => {
  const examples = [...read('docs/configuration.md').matchAll(/^```json\n(.*?)^```$/gms)].map(([, example = '']) => example)
  assert.notEqual(examples.length, 0)
  for (const example of examples) assert.equal(findMisfit(configSchema, JSON.parse(example) as JsonValue), null, example)
})

test('docs/configuration.md gives each setting with its values, its default and whose it is', () => {
  const onPage = rowsIn(under(read('docs/configuration.md'), 'The settings')).map(({ name, cells: [, values = '', standard, owner] }) => ({
    name,
    words: codeIn(values),
    range: values.startsWith('a whole number') ? values : null,
    standard: codeIn(standard).join() || null,
    owner: codeIn(owner).join(),
  }))
  const inSchema = Object.entries<Schema & { readonly 'x-owner': string }>(configSchema.properties).map(
    ([name, { default: value = null, 'x-owner': owner, ...schema }]) => ({
      name,
      words: schema.type === 'boolean' ? ['true', 'false'] : (schema.enum ?? []).map(String),
      range: schema.type === 'integer' ? fieldTexts.wholeNumber(schema.minimum, schema.maximum) : null,
      standard: typeof value === 'string' || value === null ? value : JSON.stringify(value),
      owner,
    }),
  )
  assert.deepEqual(onPage, inSchema)
})
