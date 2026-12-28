import { expect, test } from 'claude-code/testing'
import { commitIn, lineOf, succeedsIn } from '../mod/core/order.ts'

const order = ['Agent: CHECK-2', 'Reads: 4d5e6f7', 'Succeeds: CHECK', '', 'Look at what was built.', 'Reads: 9999999', '']

test('what an order says of its agent is read back from its first block alone', () => {
  for (const lineEnd of ['\n', '\r\n']) {
    const text = order.join(lineEnd)
    expect([succeedsIn(text), commitIn(text, 'CHECK-2')]).toEqual(['CHECK', '4d5e6f7'])
  }
  const below = ['Agent: CHECK-2', '', 'Succeeds: CHECK', 'Reads: 9999999', ''].join('\n')
  expect([succeedsIn(below), commitIn(below, 'CHECK-2')]).toEqual([null, null])
})

test('an order that names another agent gives no commit', () => {
  // A file system that ignores case opens the order of CHECK-2 for check-2.
  expect(commitIn(order.join('\n'), 'check-2')).toBeNull()
})

test('an agent is followed back over those in whose place it goes on, and orders that name each other end it', () => {
  const orders = [
    { name: 'CHECK', succeeds: null },
    { name: 'CHECK-2', succeeds: 'CHECK' },
    { name: 'CHECK-3', succeeds: 'CHECK-2' },
    { name: 'CHECK-4', succeeds: 'CHECK-5' },
    { name: 'CHECK-5', succeeds: 'CHECK-4' },
  ]
  expect(lineOf(orders, 'CHECK-3')).toEqual(['CHECK-3', 'CHECK-2', 'CHECK'])
  expect(lineOf(orders, 'CHECK-4')).toEqual(['CHECK-4', 'CHECK-5'])
  expect(lineOf(orders, 'CHECK-9')).toEqual(['CHECK-9'])
})
