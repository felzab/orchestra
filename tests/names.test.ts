import { expect, test } from 'claude-code/testing'
import { isSessionName, refuseName, refuseTaken } from '../mod/core/names.ts'
import { nameTexts } from '../mod/text/names.ts'

const branches = ['main', 'shop-3', 'Till-2', 'site-3-fix', 'my-site-1']

for (const name of ['shop2', 'price-list', 'price-list-2026']) {
  test(`"${name}" may be a work's name`, () => {
    expect(refuseName(name)).toBe(null)
    expect(refuseTaken(name, [], branches)).toBe(null)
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
    expect(refuseName(name)).toBe(nameTexts.form)
  })
}

for (const name of ['issues', 'trash']) {
  test(`"${name}" is a name orchestra itself uses`, () => {
    expect(refuseName(name)).toBe(nameTexts.own(name))
  })
}

test('the name of another work is refused', () => {
  const folders = [{ name: 'booking-page', value: 'work' }] as const
  expect(refuseTaken('booking-page', folders, branches)).toBe(nameTexts.work('booking-page'))
})

test('the name of a folder that is no work is refused, in any case', () => {
  expect(refuseTaken('old-shop', [{ name: 'Old-Shop', value: 'other' }], branches)).toBe(nameTexts.other('Old-Shop'))
})

test('a branch that a session would be named after is refused and named, in any case', () => {
  expect(refuseTaken('shop', [], branches)).toBe(nameTexts.branch('shop-3'))
  expect(refuseTaken('till', [], branches)).toBe(nameTexts.branch('Till-2'))
})

test("a branch that only looks alike is in nobody's way", () => {
  expect(refuseTaken('site', [], branches)).toBe(null)
})

test("a session is named after its work, with a number from 1 on or as the work's plan", () => {
  for (const name of ['shop-plan', 'shop-1', 'shop-20']) expect(isSessionName('shop', name), name).toBe(true)
  for (const name of ['checkout', 'Phase 2', 'shop', 'shop-', 'shop-0', 'shop-02', 'Shop-1', 'till-1', 'shop-1\n']) {
    expect(isSessionName('shop', name), name).toBe(false)
  }
})
