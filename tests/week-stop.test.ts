// When the week holds, by its figures alone.
import { expect, test } from 'claude-code/testing'
import { hasRoomForCheck, isHeld, type WeekFacts } from '../mod/core/week-stop.ts'

const facts: WeekFacts = { share: 80, stop: 80, mayUseCredits: false, continueAfterReset: false, waitsForPerson: null }

test('from the stop on new agents are held, and below it only where the week has begun anew and waits for the person', () => {
  const cases: readonly (readonly [string, Partial<WeekFacts>, boolean])[] = [
    ['below the stop', { share: 79.9 }, false],
    ['at the stop', {}, true],
    ['above it, whatever the yes to paid use says', { share: 100, mayUseCredits: true }, true],
    ['a stop of 100, below the limit', { stop: 100, share: 99.9 }, false],
    ['a stop of 100, at the limit', { stop: 100, share: 100 }, true],
    ['the same with their yes to paid use', { stop: 100, share: 100, mayUseCredits: true }, false],
    ['a new week that waits for their word', { share: 0, waitsForPerson: 81 }, true],
    ['one after which the work goes on by itself', { share: 0, waitsForPerson: 81, continueAfterReset: true }, false],
    ['a stop that was raised since', { share: 82, stop: 90, waitsForPerson: 82 }, false],
  ]
  for (const [what, change, held] of cases) expect([what, isHeld({ ...facts, ...change })]).toEqual([what, held])
})

test('a check has room up to two points above the stop, never at 100, and needs none below it', () => {
  for (const [share, stop, hasRoom] of [
    [79, 80, false],
    [80, 80, true],
    [82, 80, true],
    [82.1, 80, false],
    [99.9, 98, true],
    [100, 98, false],
    [100, 100, false],
  ] as const) {
    expect([share, stop, hasRoomForCheck({ share, stop })]).toEqual([share, stop, hasRoom])
  }
})
