import { expect, test } from 'claude-code/testing'
import { refuseName } from '../mod/core/names.ts'
import { nameTexts } from '../mod/text/names.ts'

const taken = {
  works: ['booking-page'],
  others: ['features', 'Old-Shop'],
  branches: ['main', 'shop-3', 'Till-2', 'site-3-fix', 'my-site-1'],
}

for (const name of ['shop2', 'price-list', 'price-list-2026']) {
  test(`"${name}" may be a work's name`, () => {
    expect(refuseName(name, taken)).toBe(null)
  })
}

for (const name of [
  '',
  'Shop',
  'a-b-c-d',
  'price_list',
  'price list',
  '-shop',
  'shop-',
  'a--b',
  '../shop',
  'käse',
  'a\n',
]) {
  test(`${JSON.stringify(name)} has not the form of a name`, () => {
    expect(refuseName(name, taken)).toBe(nameTexts.form(name))
  })
}

for (const name of ['issues', 'trash']) {
  test(`"${name}" is a name orchestra itself uses`, () => {
    expect(refuseName(name, taken)).toBe(nameTexts.own(name))
  })
}

test('the name of another work is refused', () => {
  expect(refuseName('booking-page', taken)).toBe(nameTexts.work('booking-page'))
})

test('the name of a folder that is no work is refused, in any case', () => {
  expect(refuseName('features', taken)).toBe(nameTexts.other('features'))
  expect(refuseName('old-shop', taken)).toBe(nameTexts.other('Old-Shop'))
})

test('a branch that a session would be named after is refused and named, in any case', () => {
  expect(refuseName('shop', taken)).toBe(nameTexts.branch('shop-3'))
  expect(refuseName('till', taken)).toBe(nameTexts.branch('Till-2'))
})

test("a branch that only looks alike is in nobody's way", () => {
  expect(refuseName('site', taken)).toBe(null)
})
