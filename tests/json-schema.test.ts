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

test('a value that fits has no misfit', () => {
  const full = { work: 'shop', way: 'full', lines: ['One.'], share: 100, until: { day: 1.5, more: true } }
  const fitting: JsonValue[] = [{ work: 'shop' }, full, { work: 'shop', until: null }]
  for (const value of fitting) expect(findMisfit(order, value)).toBe(null)
})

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

test('every misfit is named, a field nobody named first in its object, and the first is the one findMisfit gives', () => {
  const value = { wrok: 'shop', way: 'planted', lines: ['One.', 2, 3], until: {} }
  const all = [
    'there is no field "wrok"; the fields are work, way, lines, share and until',
    '"work" is missing; it takes a text that is not empty',
    '"way" takes small or full',
    '"lines[1]" takes a text that is not empty',
    '"lines[2]" takes a text that is not empty',
    '"until.day" is missing; it takes a number',
  ]
  expect(findMisfits(order, value)).toEqual(all)
  expect(findMisfit(order, value)).toBe(all[0])
  expect(findMisfits(order, { work: 'shop' })).toEqual([])
})

test('where one field is known, the answer to another one names it', () => {
  const one: Schema = { type: 'object', properties: { set: { type: 'object' } }, additionalProperties: false }
  expect(findMisfit(one, { colour: 1 })).toBe('there is no field "colour"; the only one is "set"')
})

test('a keyword counts for its own type alone', () => {
  const either: Schema = { type: ['string', 'integer', 'null'], minLength: 2, pattern: '^[a-z]+$', maximum: 9 }
  for (const value of ['ab', 9, null]) expect(findMisfit(either, value)).toBe(null)
  for (const value of ['a', 'A1', 10]) {
    expect(findMisfit(either, value)).toBe(
      'the value takes a text of the form ^[a-z]+$, a whole number of at most 9 or null',
    )
  }
})

test('a type holds beside a list of values and beside alternatives', () => {
  const either: Schema = { type: 'object', anyOf: [{ required: ['command'] }, { required: ['requirement'] }] }
  expect(findMisfit(either, { requirement: 'R1' })).toBe(null)
  for (const value of ['planted', null, 7, []]) expect(findMisfit(either, value)).toBe('the value takes an object')
  expect(findMisfit(either, {})).toBe('"command" is missing or "requirement" is missing')
  const word: Schema = { type: 'string', enum: ['all', 1] }
  expect(findMisfit(word, 'all')).toBe(null)
  for (const value of ['planted', 1]) expect(findMisfit(word, value)).not.toBe(null)
})

test('a description stands in the place of a pattern', () => {
  const time: Schema = { type: ['string', 'null'], pattern: '^\\d+$', description: 'A day such as 20260102.' }
  expect(findMisfit(time, 'planted')).toBe('the value takes a day such as 20260102 or null')
})

test('a length counts characters', () => {
  expect(findMisfit({ type: 'string', minLength: 2 }, '\u{1f332}')).toBe(
    'the value takes a text of at least 2 characters',
  )
})
