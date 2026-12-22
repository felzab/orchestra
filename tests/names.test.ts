import { expect, test } from 'claude-code/testing'
import { isSessionName, refuseName, refuseTaken } from '../mod/core/names.ts'
import { nameTexts } from '../mod/text/names.ts'

test('a name is one to three words of small letters and digits, and none orchestra uses itself', () => {
  for (const name of ['shop2', 'price-list', 'price-list-2026']) expect(refuseName(name), name).toBe(null)
  const malformed = [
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
  ]
  for (const name of malformed) expect(refuseName(name), JSON.stringify(name)).toBe(nameTexts.form)
  for (const name of ['issues', 'started']) expect(refuseName(name)).toBe(nameTexts.own(name))
})

test('the name of another work is refused, and that of a folder that is no work, in any case', () => {
  const work = { name: 'booking-page', value: 'work' } as const
  expect(refuseTaken('booking-page', [work])).toBe(nameTexts.work('booking-page'))
  expect(refuseTaken('old-shop', [{ name: 'Old-Shop', value: 'other' }])).toBe(nameTexts.other('Old-Shop'))
})

test("a session is named after its work, with a number from 1 on or as the work's plan", () => {
  for (const name of ['shop-plan', 'shop-1', 'shop-20']) expect(isSessionName('shop', name), name).toBe(true)
  for (const name of ['checkout', 'Phase 2', 'shop', 'shop-', 'shop-0', 'shop-02', 'Shop-1', 'till-1', 'shop-1\n']) {
    expect(isSessionName('shop', name), name).toBe(false)
  }
})
