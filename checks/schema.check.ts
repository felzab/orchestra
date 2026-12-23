// Holds two pages to what the mod writes and reads. A person mends a damaged file by docs/state.md, and changes a setting
// by docs/configuration.md; a page that has fallen behind would have them write what the mod then refuses.

import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { configSchema } from '../mod/core/config.ts'
import { cacheFiles, dataFiles } from '../mod/core/files.ts'
import { allowedBy, findMisfit } from '../mod/core/json-schema.ts'
import { fileSchemas, logKinds } from '../mod/core/records.ts'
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

/** The fields of an object. Where a line has one of several forms, those of all, required where every form needs them. */
function partsOf(schema: Schema): { properties: [name: string, schema: Schema][]; required: readonly string[] } {
  if (schema.properties) return { properties: Object.entries(schema.properties), required: schema.required ?? [] }
  const forms = (schema.anyOf ?? []).map(partsOf)
  const all = forms.flatMap((form) => form.properties)
  const merged = [...new Set(all.map(([name]) => name))].map((name): [string, Schema] => {
    const each = all.filter(([other]) => other === name).map(([, one]) => one)
    const words = each.flatMap((one) => one.enum ?? [])
    return [name, { ...each[0], ...(words.length > 0 ? { enum: words } : {}) }]
  })
  const isRequired = (name: string) => forms.every((form) => form.required.includes(name))
  return { properties: merged, required: merged.map(([name]) => name).filter(isRequired) }
}

/** Each field on a line: its path and the words it is held to, `null` among them. */
const describe = (field: string, words: readonly string[]) => `${field}: ${[...new Set(words)].sort().join(', ')}`

function fieldsOf(schema: Schema, inside = ''): string[] {
  const { properties, required } = partsOf(schema)
  return properties.flatMap(([name, field]) => {
    const path = `${inside}${name}`
    // The mod takes an empty field as `null` and as missing alike, so the page says `null` for both.
    const words = [...(field.enum ?? []).map(String), ...(required.includes(name) ? [] : ['null'])]
    const below = field.items ? fieldsOf(field.items, `${path}[].`) : fieldsOf(field, `${path}.`)
    return [describe(path, words), ...below]
  })
}

const forms = under(statePage, '## What stands in each file')

test('docs/state.md gives the fields of each file that has a form, and of no other', () => {
  const described = [...forms.matchAll(/^### `(.+)`$/gm)].map(([, name = '']) => name)
  assert.deepEqual(described.sort(), Object.keys(fileSchemas).sort())
})

for (const [name, schema] of Object.entries(fileSchemas)) {
  test(`docs/state.md gives the fields of ${name} as they are`, () => {
    const rows = rowsIn(under(forms, `### \`${name}\``))
    const onPage = rows.map(({ name: field, cells: [takes] }) => describe(field, codeIn(takes)))
    assert.deepEqual(onPage.sort(), fieldsOf(schema).sort())
  })
}

test('docs/state.md lists each kind of a line of the log, once', () => {
  const listed = [...under(forms, '### `<work>/log/<k>.jsonl`').matchAll(/^- `([^`]+)`: /gm)].map(([, kind]) => kind)
  assert.deepEqual(listed, [...logKinds])
})

test('each example in docs/state.md and docs/configuration.md is one the mod can read', () => {
  const examples = (text: string) =>
    [...text.matchAll(/^( *)```json\n(.*?)^ *```$/gms)].map(([, , example = '']) => example)
  const schemas: Readonly<Record<string, Schema>> = { ...fileSchemas, 'my-settings.json': configSchema }
  const misfits = (name: string, example: string) => findMisfit(schemas[name] ?? {}, JSON.parse(example) as JsonValue)

  const found = [
    ...examples(under(statePage, '### The file in `held/` is damaged')).map((one) => ['held/<workspace>.json', one]),
    ...examples(under(statePage, '### `my-settings.json` is damaged')).map((one) => ['my-settings.json', one]),
    ...examples(read('docs/configuration.md')).map((one) => ['my-settings.json', one]),
    ...Object.keys(fileSchemas).flatMap((name) =>
      examples(under(forms, `### \`${name}\``))
        .flatMap((one) => (name.endsWith('.jsonl') ? one.trim().split('\n') : [one]))
        .map((one) => [name, one]),
    ),
  ]
  // Without this an example the search misses would pass.
  const shown = new Set(found.map(([name]) => name))
  const expected = ['held/<workspace>.json', 'my-settings.json', '<work>/work.json', '<work>/ledger/<k>.jsonl']
  assert.deepEqual([...shown], expected)
  for (const [name = '', example = ''] of found) assert.equal(misfits(name, example), null, name)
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
