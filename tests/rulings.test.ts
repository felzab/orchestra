import { expect, test } from 'claude-code/testing'
import { asRuling, type Ruling } from '../mod/core/records.ts'
import { timeAt } from '../mod/core/time.ts'
import type { JsonObject } from '../mod/core/types.ts'
import { makeScope } from '../mod/events/session.ts'
import { type NewRuling, recordRulings } from '../mod/io/rulings.ts'
import { secretStrings } from '../mod/text/secrets.ts'
import { data, makeCaller, me, run, worked } from './caller.ts'

const path = `${data}/shop/rulings.jsonl`
const now = Date.UTC(2026, 0, 2, 3, 4, 5)

const inDialog: NewRuling = {
  question: 'Which colour?',
  options: ['Blue (Recommended)', 'Red'],
  recommended: 'Blue (Recommended)',
  answer: 'Blue (Recommended)',
  reach: 'question',
  source: 'dialog',
  withdraws: null,
  sets: null,
  note: null,
  replaces: null,
}
const inChat: NewRuling = {
  ...inDialog,
  question: null,
  options: [],
  recommended: null,
  answer: 'Use "Grün" & no red,\nfor this session.',
  reach: 'session',
  source: 'chat',
  sets: { agentModel: 'haiku' },
}
const onPage: NewRuling = { ...inDialog, source: 'page', page: 'colours', round: 1, item: 2, marked: true, note: 'Dark.' }

const linesIn = (files: ReadonlyMap<string, string>): string[] => (files.get(path) ?? '').split('\n').slice(0, -1)

test('answers from the dialog, the chat and a page stand in the record as given, each under a number of its own', async () => {
  // The session has ended and the next has not begun. The second line was damaged by hand.
  const given = worked(me, { end: '2026-01-02T03:04:05+00:00' }).files
  const old = [JSON.stringify({ ...inDialog, number: 1, at: timeAt(now), session: 'shop-1' }), '{"number": 2,']
  const engine = makeCaller({ now, files: { ...given, [path]: `${old.join('\n')}\n` } })
  const scope = await makeScope(engine.$, run)
  // As where one that was widened is handed on with the fields of the earlier line.
  const earlier = { ...onPage, number: 1, at: '2020-01-01T00:00:00Z', session: 'till-1' }
  const answered = await Promise.all([
    recordRulings(engine.$, scope, [inDialog, inChat]),
    recordRulings(engine.$, scope, [earlier]),
  ])
  expect(answered).toEqual([
    { kind: 'recorded', numbers: [3, 4], masked: [], fault: null },
    { kind: 'recorded', numbers: [5], masked: [], fault: null },
  ])
  const lines = linesIn(engine.files)
  expect(lines.slice(0, 2)).toEqual(old)
  const wanted = [inDialog, inChat, onPage].map((ruling, place): Ruling => {
    return { ...ruling, number: 3 + place, at: timeAt(now), session: 'shop-1' }
  })
  expect(lines.slice(2).map((line) => asRuling(JSON.parse(line) as JsonObject))).toEqual(
    wanted.map((value) => ({ kind: 'fits', value })),
  )
  // One write for each call, so that a kill leaves all of its lines or none.
  expect(engine.steps.filter((step) => step.startsWith('rename ') && step.endsWith(` ${path}`))).toHaveLength(2)
})

test("a secret in a ruling reaches no file, and those are named where it stood in the person's words", async () => {
  // Made up and put together as the test runs, so that no scanner takes this file for a leak.
  const key = ['ghp', 'Zq7Rw2Lx9Tb4'.repeat(3)].join('_')
  const engine = makeCaller(worked(me))
  const rulings = [
    { ...inDialog, answer: `Use ${key}.` },
    inDialog,
    { ...onPage, note: `It is ${key}.` },
    { ...inDialog, question: `Is ${key} right?` },
  ]
  const answer = await recordRulings(engine.$, await makeScope(engine.$, run), rulings)
  expect(answer).toMatchObject({ kind: 'recorded', masked: [0, 2] })
  expect([...engine.files.values()].join('\n')).not.toContain(key)
  expect(linesIn(engine.files).map((line) => line.split(secretStrings.removed).length - 1)).toEqual([1, 0, 1, 1])
})

test('where an answer cannot be recorded the caller hears why, and no file is changed', async () => {
  const cases = [
    { given: worked(me), isHeld: true, answer: { kind: 'held', path } },
    { given: worked('another'), isHeld: false, answer: null },
  ]
  for (const { given, isHeld, answer } of cases) {
    const engine = makeCaller(given)
    const before = [...engine.files]
    if (isHeld) engine.holdFile(path, 'EBUSY', Infinity)
    expect(await recordRulings(engine.$, await makeScope(engine.$, run), [inDialog, inChat])).toEqual(answer)
    expect([...engine.files]).toEqual(before)
  }
  const engine = makeCaller(worked(me))
  const before = [...engine.files]
  const misfit = [inDialog, { ...inChat, withdraws: 0 }]
  await expect(recordRulings(engine.$, await makeScope(engine.$, run), misfit)).rejects.toThrow('"withdraws"')
  expect([...engine.files]).toEqual(before)
})
