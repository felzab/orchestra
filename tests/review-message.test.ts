import { expect, test } from 'claude-code/testing'
import { fixMessage, fixReadingOf } from '../mod/core/review-message.ts'

const reading = {
  commit: '4d5e6f7',
  tree: 'C:/cache/shop/shop-1/review/slice-2/tree',
  diff: 'C:/cache/shop/shop-1/review/slice-2/fix-1.diff',
  entries: ['L-3', 'L-12'],
}

test('what a reader is asked to read of a fix is read back from the message, and from no other', () => {
  const message = fixMessage(reading)
  expect(fixReadingOf(message)).toEqual(reading)
  const [heading = '', commit = '', ...rest] = message.split('\n')
  const others = [
    '',
    'Please read the fix.',
    `Hello.\n${message}`,
    [heading, 'Commit: ', ...rest].join('\n'),
    [heading, ...rest].join('\n'),
    [heading, commit].join('\n'),
  ]
  expect(others.map(fixReadingOf)).toEqual(others.map(() => null))
})
