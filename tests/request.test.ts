import { expect, test } from 'claude-code/testing'
import { addToRequest } from '../mod/core/request.ts'

test('each sentence stands word for word on a numbered line of its own, each line break in it as one space', () => {
  const sentences = [
    'Build a page, e.g. version 1.0\nof it.',
    '  Keep "it" short!  ',
    'a\r\nb\rc\u20287. d\u2029e\u00858. f',
  ]
  expect(addToRequest(null, sentences, '2026-01-02')).toBe(
    '1. Build a page, e.g. version 1.0 of it.\n2.   Keep "it" short!  \n3. a b c 7. d e 8. f\n',
  )
})

test('a later addition stands under its date and goes on counting', () => {
  const first = addToRequest(null, ['One.', 'Two.'], '2026-01-02')
  const second = addToRequest(first, ['Three.', '7. is my lucky number.'], '2026-02-03')
  expect(second).toBe(`${first}\n## 2026-02-03\n\n3. Three.\n4. 7. is my lucky number.\n`)
  expect(addToRequest(second, ['Done.'], '2026-03-04')).toBe(`${second}\n## 2026-03-04\n\n5. Done.\n`)
})

test('a file whose last line break was taken away by hand keeps its last sentence apart', () => {
  expect(addToRequest('1. One.', ['Two.'], '2026-02-03')).toBe('1. One.\n\n## 2026-02-03\n\n2. Two.\n')
})
