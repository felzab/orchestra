import { expect, test } from 'claude-code/testing'
import { numberedName, refuseName } from '../mod/core/names.ts'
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

test('a name with a number is a name again, and reads neither as a session nor as another number', () => {
  const cases = [['shop', 'shop2'], ['full-check-two', 'full-check-two2'], ['taxes-2026', 'taxes-2026v2']] as const
  for (const [name, second] of cases) {
    expect([numberedName(name, 1), numberedName(name, 2), refuseName(second)]).toEqual([name, second, null])
  }
})
