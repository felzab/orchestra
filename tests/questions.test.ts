import type { EngineInterface } from 'claude-code'
import { expect, test } from 'claude-code/testing'
import { matchQuestion } from '../mod/core/questions.ts'
import { timeAt } from '../mod/core/time.ts'
import { makeScope } from '../mod/events/session.ts'
import { openEntry, readOpen } from '../mod/io/ledger.ts'
import {
  closeByRuling,
  holdForPerson,
  leaveUnanswered,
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

test('a question is found by its text, also where a sketch stands below it, and by no other text', () => {
  const entries = [
    { holder: 'coordinator', text: 'Is it blue?' },
    { holder: 'person', text: '' },
    { holder: 'person', text: 'Is it' },
    { holder: 'person', text: 'Is it blue?' },
    { holder: 'person', text: 'Is it blue?\nIt was red.' },
    { holder: 'person', text: `Is it round?${sketch}` },
    { holder: 'person', text: 'Is it round?' },
  ].map((entry, place) => ({ ...entry, id: `L-${String(place + 1)}`, at: timeAt(now), kind: 'question' }))
  const cases: readonly (readonly [string, string | null, number?])[] = [
    ['Is it blue?', 'L-4'],
    [`Is it blue? \r\n${sketch}`, 'L-4'],
    [`Is it blue?\nIt was red.${sketch}`, 'L-5'],
    ['Is it round?', 'L-7'],
    // Asked with the sketch first, and now without it.
    ['Is it round?', 'L-6', 6],
    ['Is it blue? And is it round?', null],
    ['Is it cheap?', null],
    ['', null],
  ]
  for (const [text, id, first] of cases) {
    expect([text, matchQuestion(entries.slice(0, first), text)?.id ?? null]).toEqual([text, id])
  }
})

test('open questions the person answers are closed in one write, each with its ruling, and no other entry is', async () => {
  const { $, files, steps } = makeCaller({ now, ...worked(me) })
  const scope = await makeScope($, run)
  await openEntry($, scope, { kind: 'question', text: 'Is it blue?', holder: 'coordinator', agent: 'CART' })
  for (const text of ['Is it cold?', 'Is it blue?', 'Is it round?', 'Is it cheap?']) {
    await holdForPerson($, scope, asked(text))
  }
  expect((await readForPerson($, scope)).items.map(({ id }) => id)).toEqual(['L-2', 'L-3', 'L-4', 'L-5'])

  const ledger = `${data}/shop/ledger/0001.jsonl`
  const writes = (): number => steps.filter((step) => step.endsWith(` ${ledger}`)).length
  const before = writes()
  const answered = [3, 4, 5].map((place) => ({ id: `L-${String(place)}`, ruling: place + 4 }))
  expect(await closeByRuling($, scope, answered)).toEqual({ kind: 'written' })
  expect(writes() - before).toBe(1)
  expect((await readForPerson($, scope)).items.map(({ id }) => id)).toEqual(['L-2'])
  expect((await readOpen($, scope)).items.map(({ id }) => id)).toEqual(['L-1', 'L-2'])
  const lines = (files.get(ledger) ?? '').trim().split('\n').slice(-3)
  expect(lines.map((line) => JSON.parse(line) as unknown)).toEqual(
    answered.map(({ id, ruling }) => ({
      id,
      at: timeAt(now),
      event: 'close',
      how: 'answered',
      evidence: `ruling ${String(ruling)}`,
    })),
  )
})

test('a question left open again keeps its one entry, with every note and with what is offered now', async () => {
  // Made up and put together as the test runs, so that no scanner takes this file for a leak.
  const key = ['ghp', 'Zq7Rw2Lx9Tb4'.repeat(3)].join('_')
  const { $, files, steps } = makeCaller({ now, ...worked(me) })
  const scope = await makeScope($, run)
  const question = `Is ${key} still in use?`
  const at = timeAt(now)
  const text = `Is ${secretStrings.removed} still in use?`
  const entry = { id: 'L-1', at, kind: 'question', text, holder: 'person', options: ['Yes', 'No'], recommended: 'Yes' }
  const opened = { kind: 'opened', id: 'L-1', isMasked: false, fault: null }
  const read = async () => (await readForPerson($, scope)).items

  // Two at once open one entry. A key in the question is none of the person's words.
  const held = await Promise.all([1, 2].map(() => holdForPerson($, scope, asked(question))))
  expect(held).toEqual([opened, opened])
  for (const note of ['It costs 3.', 'It costs 3.']) await holdForPerson($, scope, asked(question, note))
  expect(await read()).toEqual([{ ...entry, note: 'It costs 3.' }])

  const left = { ...asked(`${question}${sketch}`, `Ask Bo, not ${key}.`), options: ['Now', 'Later'], recommended: 'Now' }
  expect(await leaveUnanswered($, scope, left)).toEqual({ ...opened, isMasked: true })
  const note = `It costs 3.\nAsk Bo, not ${secretStrings.removed}.`
  const renewed = { ...entry, options: ['Now', 'Later'], recommended: 'Now', note }
  expect(await read()).toEqual([{ ...renewed, askedAt: at }])

  // Held back while the person is away, so it counts as not put to them. The same once more writes nothing.
  await holdForPerson($, scope, { ...left, note: 'It costs 3.' })
  expect(await read()).toEqual([renewed])
  const before = steps.length
  await holdForPerson($, scope, left)
  expect(steps).toHaveLength(before)

  await leaveUnanswered($, scope, { question: 'Is it round?', options: [], recommended: null, note: null })
  expect((await read()).slice(1)).toEqual([
    { id: 'L-2', at, kind: 'question', text: 'Is it round?', holder: 'person', options: [], askedAt: at },
  ])
  expect([...files.values()].join('\n')).not.toContain(key)
})

test('what the options mean stands in the note once, and a secret there is none of what the person wrote', async () => {
  const { $ } = makeCaller({ now, ...worked(me) })
  const scope = await makeScope($, run)
  // Put together as the test runs, so that no scanner takes this file for a leak.
  const key = ['ghp', 'Zq7Rw2Lx9Tb4'.repeat(3)].join('_')
  const question = { ...asked('Is it blue?'), meanings: `Yes: with ${key}\nNo: +--+\n+--+` }
  const means = `Yes: with ${secretStrings.removed}\nNo: +--+\n+--+`
  const read = async () => (await readForPerson($, scope)).items.map(({ note }) => note)
  // Held while the person is away, then put to them and left unanswered with a word of theirs.
  expect(await holdForPerson($, scope, question)).toMatchObject({ isMasked: false })
  expect(await read()).toEqual([means])
  expect(await leaveUnanswered($, scope, { ...question, note: 'Later.' })).toMatchObject({ isMasked: false })
  expect(await read()).toEqual([`${means}\nLater.`])
})

test('while the ledger cannot be read, no second entry is opened for a question that may stand there', async () => {
  const { $, files } = makeCaller({ now, ...worked(me) })
  const scope = await makeScope($, run)
  await holdForPerson($, scope, asked('Is it blue?'))
  const before = [...files]
  // Another program holds the file for the first reading alone.
  let isHeld = true
  const readFile = (path: string): Promise<string> => {
    if (!isHeld || !path.includes('/ledger/')) return $.fs.read(path)
    isHeld = false
    return Promise.reject(new Error('EBUSY: resource busy, open failed: EBUSY'))
  }
  const shut = { ...$, fs: { ...$.fs, read: readFile } } as EngineInterface
  expect(await holdForPerson(shut, scope, asked('Is it blue?'))).toMatchObject({ kind: 'unreadable' })
  expect([...files]).toEqual(before)
})
