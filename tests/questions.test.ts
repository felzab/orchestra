import { expect, test } from 'claude-code/testing'
import { timeAt } from '../mod/core/time.ts'
import { makeScope } from '../mod/events/session.ts'
import { openEntry, readOpen } from '../mod/io/ledger.ts'
import {
  closeByRuling,
  holdForPerson,
  leaveUnanswered,
  matchQuestion,
  type PersonQuestion,
  readForPerson,
} from '../mod/io/questions.ts'
import { secretStrings } from '../mod/text/secrets.ts'
import { data, makeCaller, me, run, worked } from './caller.ts'

const now = Date.UTC(2026, 0, 2, 3, 4, 5)
const sketch = '\n\n+------+\n| Blue |\n+------+'

const asked = (question: string, note: string | null = null): PersonQuestion => ({
  question,
  options: ['Yes', 'No'],
  recommended: 'Yes',
  note,
})

test('an open question the person answers is closed with the number of its ruling, and no other entry is', async () => {
  const { $, files } = makeCaller({ now, ...worked(me) })
  const scope = await makeScope($, run)
  // An agent asked the coordinator the same first, so its entry is the older.
  await openEntry($, scope, { kind: 'question', text: 'Is it blue?', holder: 'coordinator', agent: 'CART' })
  // The shorter of two that both fit is the older, so its age alone would choose it.
  await openEntry($, scope, { kind: 'question', text: 'Is it', holder: 'person' })
  await openEntry($, scope, { kind: 'question', text: 'Is it blue?', holder: 'person' })
  await holdForPerson($, scope, asked('Shall it be round?'))
  await holdForPerson($, scope, asked('Shall it be cheap?'))
  const before = await readForPerson($, scope)
  expect(before.items.map(({ id }) => id)).toEqual(['L-2', 'L-3', 'L-4', 'L-5'])

  const put = [`Is it blue?${sketch}`, 'Shall it be round?', 'Shall it be cheap?']
  const found = put.map((question) => matchQuestion(before.items, question)?.id ?? '')
  expect(found).toEqual(['L-3', 'L-4', 'L-5'])
  expect(matchQuestion((await readOpen($, scope)).items, `Is it blue?${sketch}`)?.id).toBe('L-3')
  expect(matchQuestion(before.items, 'It is blue?')).toBeNull()

  expect(await closeByRuling($, scope, found.slice(0, 2), 7)).toEqual({ kind: 'written' })
  expect(await closeByRuling($, scope, found.slice(2), 8)).toEqual({ kind: 'written' })
  expect((await readForPerson($, scope)).items.map(({ id }) => id)).toEqual(['L-2'])
  expect((await readOpen($, scope)).items.map(({ id }) => id)).toEqual(['L-1', 'L-2'])
  const lines = (files.get(`${data}/shop/ledger/0001.jsonl`) ?? '').trim().split('\n').slice(-3)
  expect(lines.map((line) => JSON.parse(line) as unknown)).toEqual(
    [7, 7, 8].map((ruling, place) => ({
      id: found[place],
      at: timeAt(now),
      event: 'close',
      how: 'answered',
      evidence: `ruling ${String(ruling)}`,
    })),
  )
})

test('a question left open again keeps its one entry, which holds the last note and when it was put', async () => {
  // Made up and put together as the test runs, so that no scanner takes this file for a leak.
  const key = ['ghp', 'Zq7Rw2Lx9Tb4'.repeat(3)].join('_')
  const { $, files } = makeCaller({ now, ...worked(me) })
  const scope = await makeScope($, run)
  const question = `Is ${key} still in use?`
  const entry = { id: 'L-1', at: timeAt(now), kind: 'question', holder: 'person', options: ['Yes', 'No'], recommended: 'Yes' }
  const text = `Is ${secretStrings.removed} still in use?`
  const askedAt = timeAt(now)

  // Held while the person is away, so it was not put to them. The same again changes nothing.
  for (const note of [null, null, 'It costs 3.']) {
    expect(await holdForPerson($, scope, asked(question, note))).toEqual({ kind: 'opened', id: 'L-1' })
  }
  expect((await readForPerson($, scope)).items).toEqual([{ ...entry, text, note: 'It costs 3.' }])

  const left = asked(`${question}${sketch}`, `Ask Bo, not ${key}.`)
  expect(await leaveUnanswered($, scope, left)).toEqual({ kind: 'opened', id: 'L-1' })
  const other = { question: 'Is it round?', options: [], recommended: null, note: null }
  expect(await leaveUnanswered($, scope, other)).toEqual({ kind: 'opened', id: 'L-2' })
  expect((await readForPerson($, scope)).items).toEqual([
    { ...entry, text, note: `Ask Bo, not ${secretStrings.removed}.`, askedAt },
    { id: 'L-2', at: timeAt(now), kind: 'question', text: 'Is it round?', holder: 'person', options: [], askedAt },
  ])
  expect([...files.values()].join('\n')).not.toContain(key)
})
