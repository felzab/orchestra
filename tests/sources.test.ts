import { expect, test } from 'claude-code/testing'
import type { Ruling } from '../mod/core/records.ts'
import { judgeRuling, readSource, standingRulings } from '../mod/core/sources.ts'

const at = '2026-01-02T03:04:05+01:00'

test('a source gives its sentences, its rulings and what it was derived from, and another form gives null', () => {
  const none = { sentences: [], rulings: [], derived: null }
  const words = 'R4, "What an agent loads", derived: twice'
  const others = ['', '3', 'request 2', 'sentence 0', 'sentences 1', 'sentence 1 ruling 2', 'sentence 1,']
  const cases: readonly (readonly [string, object | null])[] = [
    ['sentence 3', { ...none, sentences: [3] }],
    ['sentence 3, ruling 12,sentence 1', { ...none, sentences: [3, 1], rulings: [12] }],
    [`derived: ${words}`, { ...none, derived: words }],
    ['ruling 2, derived: the plan, part 1', { ...none, rulings: [2], derived: 'the plan, part 1' }],
    ...[...others, 'derived:', ', derived: x'].map((text) => [text, null] as const),
  ]
  for (const [text, source] of cases) expect([text, readSource(text)]).toEqual([text, source])
})

test('a widened ruling counts under each of its numbers, and one replaced by another answer or withdrawn under none', () => {
  const ruling = (number: number, answer: string, given: Partial<Ruling> = {}): Ruling => ({
    ...{ number, at, session: 'shop-1', question: null, options: [], recommended: null, answer },
    ...{ reach: 'session', source: 'chat', withdraws: null, sets: null, note: null, replaces: null },
    ...given,
  })
  const numbersOf = (...rulings: readonly Ruling[]) =>
    standingRulings(rulings).map((one) => [one.ruling.number, one.numbers])
  const widened = [ruling(1, 'Red'), ruling(2, 'Big'), ruling(3, 'Red', { replaces: 1, reach: 'work' })]
  expect(numbersOf(...widened)).toEqual([
    [2, [2]],
    [3, [1, 3]],
  ])
  // What both callers of `judgeRuling` leave to it: a source nobody can read asks for the person's word, and one that
  // names the ruling by its later number is as old as its first.
  const standing = standingRulings(widened)
  expect(judgeRuling('request, sentence 1', undefined, standing)).toBe('needed')
  expect(judgeRuling('ruling 3', 2, standing)).toBe(null)
  // By either number the whole ruling is meant.
  expect(numbersOf(...widened, ruling(4, 'Blue', { replaces: 1 }))).toEqual([
    [2, [2]],
    [4, [4]],
  ])
  expect(numbersOf(...widened, ruling(4, 'No colour after all.', { withdraws: 3 }))).toEqual([
    [2, [2]],
    [4, [4]],
  ])
})
