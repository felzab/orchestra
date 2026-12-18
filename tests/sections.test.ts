import { expect, test } from 'claude-code/testing'
import { makeScope } from '../mod/events/session.ts'
import { printSections } from '../mod/ops/sections.ts'
import { broken, callOf, faultsIn, makeCaller, run } from './caller.ts'

test('sections are printed in their order, and one that breaks leaves the others', async () => {
  const engine = makeCaller()
  const scope = await makeScope(engine.$, run)
  const section = (name: string, ...lines: string[]) => ({ name, lines: () => Promise.resolve(lines) })
  const text = await printSections(
    engine.$,
    { ...scope, ...callOf('status', 'person'), isTyped: true, notes: [] },
    'status',
    [section('first', 'one', 'two'), section('silent'), { name: 'broken', lines: broken }, section('last', 'three')],
  )
  const [first, left = '', last] = text.split('\n\n')
  expect([first, last]).toEqual(['one\ntwo', 'three'])
  expect(left).toStartWith('The part "broken" broke and is left out.')
  expect(faultsIn(engine)).toHaveLength(1)
})
