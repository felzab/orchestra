import { expect, test } from 'claude-code/testing'
import { findMisfit, findMisfits } from '../mod/core/json-schema.ts'
import type { JsonValue, Schema } from '../mod/core/types.ts'

const order: Schema = {
  type: 'object',
  properties: {
    work: { type: 'string', minLength: 1 },
    way: { enum: ['small', 'full'] },
    lines: { type: 'array', items: { type: 'string', minLength: 1 }, minItems: 1 },
    share: { type: 'integer', minimum: 1, maximum: 100 },
    until: {
      anyOf: [{ type: 'null' }, { type: 'object', properties: { day: { type: 'number' } }, required: ['day'] }],
    },
  },
  required: ['work'],
  additionalProperties: false,
}

test('what does not fit is named with what it allows, and without its value', () => {
  const misfits: [JsonValue, string][] = [
    ['planted', 'the value takes an object'],
    [{ wrok: 'planted' }, 'there is no field "wrok"; the fields are work, way, lines, share and until'],
    [
      { constructor: 'planted', work: 'shop' },
      'there is no field "constructor"; the fields are work, way, lines, share and until',
    ],
    [{ way: 'full' }, '"work" is missing; it takes a text that is not empty'],
    [{ work: 3 }, '"work" takes a text that is not empty'],
    [{ work: '' }, '"work" takes a text that is not empty'],
    [{ work: 'shop', way: 'planted' }, '"way" takes small or full'],
    [{ work: 'shop', lines: 'planted' }, '"lines" takes a list of at least 1 entry, each a text that is not empty'],
    [{ work: 'shop', lines: [] }, '"lines" takes a list of at least 1 entry, each a text that is not empty'],
    [{ work: 'shop', lines: ['One.', 2] }, '"lines[1]" takes a text that is not empty'],
    [{ work: 'shop', share: 0 }, '"share" takes a whole number from 1 to 100'],
    [{ work: 'shop', share: 101 }, '"share" takes a whole number from 1 to 100'],
    [{ work: 'shop', share: 1.5 }, '"share" takes a whole number from 1 to 100'],
    [{ work: 'shop', until: 'planted' }, '"until" takes null or an object'],
    [{ work: 'shop', until: {} }, '"until.day" is missing; it takes a number'],
  ]
  for (const [value, misfit] of misfits) expect(findMisfit(order, value)).toBe(misfit)
})

test('every misfit is named, a field nobody named first in its object, and what fits has none', () => {
  expect(findMisfits(order, { wrok: 'shop', way: 'planted', lines: ['One.', 2, 3], until: {} })).toEqual([
    'there is no field "wrok"; the fields are work, way, lines, share and until',
    '"work" is missing; it takes a text that is not empty',
    '"way" takes small or full',
    '"lines[1]" takes a text that is not empty',
    '"lines[2]" takes a text that is not empty',
    '"until.day" is missing; it takes a number',
  ])
  const full = { work: 'shop', way: 'full', lines: ['One.'], share: 100, until: { day: 1.5, more: true } }
  const fitting: JsonValue[] = [full, { work: 'shop' }, { work: 'shop', until: null }]
  for (const value of fitting) expect(findMisfits(order, value)).toEqual([])
})

test('each keyword counts for its own type, beside the others and in words', () => {
  const only: Schema = { type: 'object', properties: { set: { type: 'object' } }, additionalProperties: false }
  const mixed: Schema = { type: ['string', 'integer', 'null'], minLength: 2, pattern: '^[a-z]+$', maximum: 9 }
  const ofMixed = 'the value takes a text of the form ^[a-z]+$, a whole number of at most 9 or null'
  const either: Schema = { type: 'object', anyOf: [{ required: ['command'] }, { required: ['requirement'] }] }
  const word: Schema = { type: 'string', enum: ['all', 1] }
  const day: Schema = { type: ['string', 'null'], pattern: '^\\d+$', description: 'A day such as 20260102.' }
  const cases: readonly (readonly [
    Schema,
    fitting: readonly JsonValue[],
    other: readonly JsonValue[],
    said: string,
  ])[] = [
    [only, [{}], [{ colour: 1 }], 'there is no field "colour"; the only one is "set"'],
    [mixed, ['ab', 9, null], ['a', 'A1', 10], ofMixed],
    [either, [{ requirement: 'R1' }], ['planted', null, []], 'the value takes an object'],
    [either, [], [{}], '"command" is missing or "requirement" is missing'],
    [word, ['all'], ['planted', 1], 'the value takes all or 1'],
    // A description stands in the place of a pattern.
    [day, ['20260102'], ['planted'], 'the value takes a day such as 20260102 or null'],
    // A length counts characters.
    [{ type: 'string', minLength: 2 }, ['ab'], ['\u{1f332}'], 'the value takes a text of at least 2 characters'],
  ]
  for (const [schema, fitting, other, said] of cases) {
    expect(fitting.map((value) => findMisfit(schema, value))).toEqual(fitting.map(() => null))
    expect(other.map((value) => findMisfit(schema, value))).toEqual(other.map(() => said))
  }
})
