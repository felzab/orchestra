import { expect, test } from 'claude-code/testing'
import { readTyped } from '../mod/core/fields.ts'
import type { InputSchema, JsonObject } from '../mod/core/types.ts'

const fields: InputSchema = {
  type: 'object',
  properties: {
    work: { type: 'string' },
    count: { type: 'integer' },
    new: { type: 'boolean' },
    request: { type: 'array', items: { type: 'string' } },
    set: { type: 'object' },
    title: { type: ['string', 'null'] },
    level: { enum: [1, 2, 'all'] },
  },
  additionalProperties: false,
}
const read = (args: string) => readTyped(args, (operation) => (operation === 'open' ? fields : null))
const call = (input: JsonObject) => ({ kind: 'call', operation: 'open', input })
const malformed = (reason: string) => ({ kind: 'malformed', operation: 'open', reason })

test('nothing typed asks for the list, a question mark behind a name for its fields, and an unknown name is given back', () => {
  for (const args of ['', ' \n']) expect(read(args)).toEqual({ kind: 'list' })
  expect(read(' open  ? ')).toEqual({ kind: 'fields', operation: 'open' })
  expect(read('opne work=shop')).toEqual({ kind: 'unknown' })
})

test('fields are typed as name=value, and each value is read by the type of its field', () => {
  const input = { request: ['The shop\'s "door" ]', 'Two.'], set: { a: { b: null } } }
  const typed: readonly (readonly [args: string, input: JsonObject])[] = [
    ['open', {}],
    ['open work=shop  count=3\nnew=true', { work: 'shop', count: 3, new: true }],
    ['open work="the shop = [open]" count="3"', { work: 'the shop = [open]', count: 3 }],
    ['open work= title=""', { work: '', title: '' }],
    // A list or an object is JSON, also in single quotes.
    [`open request=["The shop's \\"door\\" ]", "Two."] set={"a": {"b": null}}`, input],
    [`open request='["The shop's \\"door\\" ]", "Two."]' set=' {"a": {"b": null}} '`, input],
    // The whole input is one JSON object, whose values stay as they are.
    ['open {"work": 3, "request": ["One."]}', { work: 3, request: ['One.'] }],
    // A field that takes a text gets one, whatever else it could be read as.
    ...['3', 'null', '[1]', '007'].map((text) => [`open work=${text}`, { work: text }] as const),
    ['open title=null', { title: null }],
    ['open title="null"', { title: 'null' }],
    ['open level=2', { level: 2 }],
    ['open level=all', { level: 'all' }],
    // What is not of the type stays a text, and a field nobody knows stays, which the schema refuses by the field's name.
    ['open count=many new=yes set=[1]', { count: 'many', new: 'yes', set: '[1]' }],
    ['open wrok=shop constructor=[1, 2]', { wrok: 'shop', constructor: [1, 2] }],
    // A backslash is itself but before a quote.
    ['open work="C:\\new\\table"', { work: 'C:\\new\\table' }],
    ['open work="\\\\server\\share\\\\" count=1', { work: '\\\\server\\share\\', count: 1 }],
    ['open work="say \\"yes\\""', { work: 'say "yes"' }],
  ]
  for (const [args, given] of typed) expect(read(args)).toEqual(call(given))
})

test('what cannot be read is refused with its place', () => {
  const refusals: [string, string][] = [
    [
      'open count=1 work="my shop',
      'the quote that opens the value of "work" is never closed (character 19 after /orchestra:do: "my shop)',
    ],
    [
      `open request='["One."] count=1`,
      `the quote that opens the value of "request" is never closed (character 14 after /orchestra:do: '["One."] count=1)`,
    ],
    [
      'open work=my shop',
      'a field is typed as name=value, and a value with spaces stands in double quotes (character 14 after /orchestra:do: shop)',
    ],
    ['open work=a work=b', '"work" is given twice (character 13 after /orchestra:do: work=b)'],
    ['open work="a"b', 'a space is missing after the value of "work" (character 14 after /orchestra:do: b)'],
    [
      "open work='my shop'",
      `only a JSON list or object stands in single quotes, so "work" needs double quotes (character 11 after /orchestra:do: 'my shop')`,
    ],
    [
      'open request=["One.",] count=1',
      'the value of "request" is no valid JSON (character 22 after /orchestra:do: ] count=1)',
    ],
    ['open {"work": shop}', 'this is no valid JSON (character 15 after /orchestra:do: shop})'],
    [
      'open request=["One.",\u00a0"Two."]',
      'the value of "request" is no valid JSON (character 22 after /orchestra:do: \u00a0"Two."])',
    ],
    ['open {"work": "a"', 'this is no valid JSON (character 18 after /orchestra:do, at the end)'],
    ['open {"work": "a"} count=1', 'nothing may follow the JSON object (character 20 after /orchestra:do: count=1)'],
  ]
  for (const [args, reason] of refusals) expect(read(args)).toEqual(malformed(reason))
})

test('the place of a fault shows no sign of a secret, wherever the place lies', () => {
  // Made up, and put together as the test runs, so that no scanner takes this file for a leak.
  const key = ['sk', 'live', 'Zq7Rw2Lx9Tb4'.repeat(2)].join('_')
  const lines = [['-----BEGIN', 'PRIVATE', 'KEY-----'].join(' '), 'Zq7Rw2Lx9Tb4'.repeat(5)].join('\n')
  const noField = 'a field is typed as name=value, and a value with spaces stands in double quotes'
  const refusals: [string, string][] = [
    [`open request=My key: ${key}`, `${noField} (character 17 after /orchestra:do: key: [a secret])`],
    // The first line of a private key begins before the place.
    [`open request=${lines} please`, `${noField} (character 25 after /orchestra:do: [a secret] please)`],
    [
      `open request=Use ${key} for the payments`,
      `${noField} (character 18 after /orchestra:do: [a secret] for the payments)`,
    ],
    [
      `open request='["Use this" ${key}]'`,
      `the value of "request" is no valid JSON (character 27 after /orchestra:do: [a secret]]')`,
    ],
    [
      `open request=["My key is ${key}]`,
      `the value of "request" is no valid JSON (character 15 after /orchestra:do: "My key is [a secret]])`,
    ],
  ]
  for (const [args, reason] of refusals) expect(read(args)).toEqual(malformed(reason))
})
