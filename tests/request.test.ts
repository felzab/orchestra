import { expect, test } from 'claude-code/testing'
import { addToRequest } from '../mod/core/request.ts'

const sentences = [
  'Build a booking page.',
  'It shows what is free, e.g. version 1.0\nof the list.',
  '  Keep "it" short!  ',
]

test('each sentence stands word for word on a numbered line of its own', () => {
  expect(addToRequest(null, sentences, '2026-01-02')).toBe(
    '1. Build a booking page.\n2. It shows what is free, e.g. version 1.0 of the list.\n3.   Keep "it" short!  \n',
  )
})

test('a later addition stands under its date and goes on counting', () => {
  const first = addToRequest(null, sentences, '2026-01-02')
  const second = addToRequest(first, ['Add a price.', '7. is my lucky number.'], '2026-02-03')
  expect(second).toBe(`${first}\n## 2026-02-03\n\n4. Add a price.\n5. 7. is my lucky number.\n`)
  expect(addToRequest(second, ['Done.'], '2026-03-04')).toBe(`${second}\n## 2026-03-04\n\n6. Done.\n`)
})

test('a file whose last line break was taken away by hand keeps its last sentence apart', () => {
  expect(addToRequest('1. One.', ['Two.'], '2026-02-03')).toBe('1. One.\n\n## 2026-02-03\n\n2. Two.\n')
})

test('a separator of lines or a next line, as some programs paste them, is a line break too', () => {
  const first = addToRequest(null, ['a\u20287. b\u2029c\u00858. d'], '2026-01-02')
  expect(first).toBe('1. a 7. b c 8. d\n')
  expect(addToRequest(first, ['d'], '2026-02-03')).toBe(`${first}\n## 2026-02-03\n\n2. d\n`)
})

test('a line break of Windows or of an old Mac becomes one space', () => {
  expect(addToRequest(null, ['a\r\nb\rc'], '2026-01-02')).toBe('1. a b c\n')
})
