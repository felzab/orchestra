// What of a work is still to be checked: by its size, its level, and who looked at which commit since the last wish.
import { expect, test } from 'claude-code/testing'
import type { Changes } from '../mod/core/changed-lines.ts'
import { type Due, dueOf, spanOfCheck } from '../mod/core/check.ts'
import type { Check, Work } from '../mod/core/work.ts'
import { checkRecord, lookRecord, workRecord } from './caller.ts'

const at = (minute: number): string => new Date(Date.UTC(2026, 0, 2, 4, minute)).toISOString()

/** When it was asked, the commit it stood on, and whether it answered. */
type Asked = readonly [minute: number, commit: string, isAnswered?: false]

const check = (agentId: string, errand: Check['errand'], asked: readonly Asked[], inPlaceOf: string | null = null): Check => {
  const looks = asked.map(([minute, commit, isAnswered]) => {
    const ended = isAnswered === false ? ({ answeredAt: null, status: 'failed' } as const) : { answeredAt: at(minute + 1) }
    return lookRecord({ askedAt: at(minute), commit, ...ended })
  })
  return checkRecord({ agentId, errand, inPlaceOf, looks })
}
const changes = (lines: number): Changes => ({ files: lines === 0 ? 0 : 1, lines, hasUncounted: false })

/** `since` is what nobody has looked at, and `checked` what the last fresh check had to look at, in lines. */
function due(change: Partial<Work>, since: number | Changes | null, checked: number | null = null): Due | null {
  const work = workRecord({ from: 'a', wishAt: at(0), ...change })
  return dueOf(work, typeof since === 'number' ? changes(since) : since, checked)
}
const fresh = { kind: 'all', from: 'a' } as const
const first = check('x', 'all', [[1, 'b']])
const twice = check('x', 'all', [
  [1, 'b'],
  [3, 'c'],
])

test('a work ends only once somebody has looked at all of it, and an answer that failed is none', () => {
  expect(due({}, 400)).toEqual(fresh)
  expect(due({}, 0)).toEqual(fresh)
  expect(due({}, null)).toEqual(fresh)
  expect(due({ checks: [check('x', 'all', [[1, 'b', false]])] }, 400)).toEqual(fresh)
  expect(due({ checks: [check('x', 'harm', [[1, 'b']])] }, 400)).toEqual(fresh)
  expect(due({ checks: [check('x', 'made', [[1, 'b']])] }, 400)).toEqual(fresh)
  expect(due({ checks: [first] }, 0)).toBe(null)
  expect(due({ checks: [first] }, null)).toBe(null)
  expect(due({ kind: 'question' }, 400)).toBe(null)
})

test('where whoever read how it is made named nothing worth a change, there is nothing to check', () => {
  expect(due({ checks: [check('r', 'made', [[1, 'a']])] }, 0)).toBe(null)
})

test('a few words need no check until more than 300 lines came of them', () => {
  expect(due({ level: 'unchecked' }, 300)).toBe(null)
  expect(due({ level: 'unchecked' }, 301)).toEqual(fresh)
})

test('a small wish goes to whoever checked the work last, and one of its own size to somebody fresh', () => {
  const wish = { wishAt: at(5), checks: [first, check('y', 'all', [[2, 'c']]), check('h', 'harm', [[4, 'c']])] }
  expect(due(wish, 300)).toEqual({ kind: 'wish', agentId: 'y' })
  expect(due(wish, 301)).toEqual(fresh)
  expect(due({ wishAt: at(5), checks: [check('x', 'all', [[1, 'b'], [6, 'd']])] }, 0)).toBe(null)
  // A stage is no wish, however small it is.
  expect(due({ ...wish, isStage: true }, 300)).toEqual(fresh)
})

test('a correction of more than 50 lines, or one that Git cannot count, gets one further look and no second', () => {
  const look = { kind: 'correction', agentId: 'x' }
  const uncounted = { files: 1, lines: 0, hasUncounted: true }
  expect(due({ checks: [first] }, 50)).toBe(null)
  expect(due({ checks: [first] }, 51)).toEqual(look)
  expect(due({ checks: [first] }, uncounted)).toEqual(look)
  expect(due({ checks: [first] }, 2499)).toEqual(look)
  expect(due({ checks: [twice] }, 300)).toBe(null)
  expect(due({ checks: [twice] }, uncounted)).toBe(null)
  expect(due({ checks: [first, check('y', 'all', [[2, 'b']])] }, 51)).toEqual(look)
  expect(due({ checks: [first, check('y', 'all', [[3, 'c']], 'x')] }, 300)).toBe(null)
  // What the look at a wish brings is a correction too.
  expect(due({ wishAt: at(2), checks: [twice] }, 70)).toEqual(look)
  const answered = check('x', 'all', [
    [1, 'b'],
    [3, 'c'],
    [5, 'd'],
  ])
  expect(due({ wishAt: at(2), checks: [answered] }, 70)).toBe(null)
  // A question on what it found is no further look.
  const asked = check('x', 'all', [
    [1, 'b'],
    [3, 'b'],
  ])
  expect(due({ checks: [asked] }, 70)).toEqual(look)
  // Somebody fresh beside a further look is a check of its own.
  expect(due({ checks: [twice, check('y', 'all', [[4, 'c']])] }, 900)).toEqual({ kind: 'correction', agentId: 'y' })
})

test('what was built behind a further look is a part of its own from 300 lines on, and what the check of a part brings from 2,500', () => {
  expect(due({ checks: [first] }, 2500)).toEqual({ kind: 'part', from: 'b' })
  expect(due({ checks: [twice] }, 301)).toEqual({ kind: 'part', from: 'c' })
  const part = check('y', 'all', [
    [5, 'd'],
    [7, 'e'],
  ])
  expect(due({ checks: [twice, part] }, 2499)).toBe(null)
  expect(due({ checks: [twice, check('y', 'all', [[5, 'd']]), check('z', 'all', [[7, 'e']], 'y')] }, 2499)).toBe(null)
  expect(due({ checks: [twice, part] }, 2500)).toEqual({ kind: 'part', from: 'e' })
})

test('the level `thorough` wants somebody with one harm, but not for who goes on with an earlier check', () => {
  const own = { kind: 'beside', harm: 'own' }
  const harm = check('h', 'harm', [[1, 'b']])
  expect(due({ level: 'thorough', checks: [first] }, 0)).toEqual(own)
  expect(due({ level: 'thorough', checks: [first, check('h', 'harm', [[1, 'b', false]])] }, 0)).toEqual(own)
  expect(due({ level: 'thorough', checks: [first, harm] }, 0)).toBe(null)
  expect(due({ level: 'thorough', wishAt: at(2), checks: [twice, harm] }, 0)).toBe(null)
  const inPlace = check('y', 'all', [[3, 'c']], 'x')
  expect(due({ level: 'thorough', wishAt: at(2), checks: [first, harm, inPlace] }, 0)).toBe(null)
  expect(due({ level: 'thorough', wishAt: at(2), checks: [first, harm, check('y', 'all', [[3, 'c']])] }, 0)).toEqual(own)
})

test('a check of more than 5,000 lines wants one more beside it, and two at `thorough`', () => {
  const beside = (harm: string) => ({ kind: 'beside', harm })
  const harm = check('h', 'harm', [[1, 'b']])
  expect(due({ checks: [first] }, 0, 5000)).toBe(null)
  expect(due({ checks: [first] }, 0, 5001)).toEqual(beside('own'))
  expect(due({ checks: [first] }, 0, 20_001)).toEqual(beside('missing'))
  expect(due({ checks: [first, harm] }, 0, 20_001)).toBe(null)
  expect(due({ level: 'thorough', checks: [first, harm] }, 0, 5001)).toEqual(beside('both'))
  expect(due({ level: 'thorough', checks: [first, harm, check('i', 'harm', [[1, 'b']])] }, 0, 5001)).toBe(null)
  // One that looked for the check before this part says nothing of it.
  expect(due({ checks: [first, harm, check('y', 'all', [[5, 'd']])] }, 0, 5001)).toEqual(beside('own'))
  expect(due({ checks: [twice, harm, check('y', 'all', [[5, 'd']])] }, 0, 5001)).toEqual(beside('own'))
  // One whose order named an older state looked at all since that, until a later check has its own.
  const older = { ...first, olderFrom: 'z' }
  const from = (checks: readonly Check[]) => spanOfCheck(workRecord({ from: 'a', wishAt: at(0), checks }))?.from
  expect([from([older]), from([older, check('y', 'all', [[5, 'd']])])]).toEqual(['z', 'b'])
})
