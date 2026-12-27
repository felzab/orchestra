// The answers of a page in the work's record, driven through the dispatch as the coordinator calls `answers`.
import { expect, test } from 'claude-code/testing'
import { findBlock } from '../mod/core/block.ts'
import type { Ruling } from '../mod/core/records.ts'
import { standingRulings } from '../mod/core/sources.ts'
import type { JsonObject } from '../mod/core/types.ts'
import { makeScope } from '../mod/events/session.ts'
import { changeEntry, readOpen } from '../mod/io/ledger.ts'
import { readForPerson } from '../mod/io/questions.ts'
import { leaveOpen, waitingPlace } from '../mod/io/waiting.ts'
import { recordAnswers } from '../mod/ops/answers.ts'
import { answerCall } from '../mod/ops/do.ts'
import { makeRegistry } from '../mod/ops/registry.ts'
import { answersTexts } from '../mod/text/answers.ts'
import { blockTexts } from '../mod/text/block.ts'
import { dialogTexts } from '../mod/text/dialog.ts'
import { secretStrings } from '../mod/text/secrets.ts'
import { callOf, data, faultsIn, makeCaller, me, run, worked } from './caller.ts'

const at = '2026-01-01T03:04:05+00:00'
const rulings = `${data}/shop/rulings.jsonl`
const asked = `${data}/shop/asked/k3f2.json`
const ledger = `${data}/shop/ledger/0001.jsonl`
// Made up and put together as the test runs, so that no scanner takes this file for a leak.
const key = ['ghp', 'Zq7Rw2Lx9Tb4'.repeat(3)].join('_')

const options = ['Round', 'Square'].map((name) => ({ name, line: 'It differs.' }))
const choose: JsonObject = { kind: 'choose', options, recommended: 'A', reason: 'It is calm.' }
const approve: JsonObject = { kind: 'approve', line: 'The mail.', recommended: 'fits', reason: 'It is short.' }

/** A round's items. Each asks "Question <n>?" but where it says otherwise. */
const asks = (...items: readonly JsonObject[]): readonly JsonObject[] =>
  items.map((item, index) => ({ question: `Question ${String(index + 1)}?`, ...item, number: index + 1 }))

/** A work whose session gave out the page k3f2 in these rounds, the last of which waits, with these questions open. */
function deskOf(rounds: readonly (readonly JsonObject[])[], entries: readonly string[] = []) {
  const page = {
    format: 1,
    page: 'k3f2',
    session: 'shop-1',
    link: null,
    rounds: rounds.map((items, index) => {
      return { round: index + 1, at, state: index + 1 < rounds.length ? 'replaced' : 'waiting', items }
    }),
  }
  const lines = entries.map((id) => {
    return `${JSON.stringify({ id, at, event: 'open', kind: 'question', text: `${id}?`, holder: 'person' })}\n`
  })
  const files = { [asked]: JSON.stringify(page), ...(lines.length > 0 ? { [ledger]: lines.join('') } : {}) }
  const engine = makeCaller({ files: { ...worked(me).files, ...files } })
  const { $ } = engine
  const call = (operation: string, input: JsonObject) =>
    answerCall($, makeRegistry($), callOf(operation, 'coordinator', input), run)
  return {
    ...engine,
    call,
    send: (round: number, ...said: readonly string[]) =>
      call('answers', { block: [`orchestra answers k3f2 round ${String(round)}`, ...said].join('\n') }),
    /** Closes this question on the person's word in the chat. */
    settleInChat: async (id: string, words: string) => {
      const { text } = await call('rule', { words, reach: 'question' })
      const evidence = /ruling \d+/.exec(text)?.[0] ?? ''
      expect((await call('settle', { close: [{ id, how: 'ruled', evidence }] })).exitCode).toBe(0)
    },
    stored: () =>
      (engine.files.get(rulings) ?? '')
        .split('\n')
        .slice(0, -1)
        .map((line) => JSON.parse(line) as Ruling),
    open: async () => (await readForPerson($, await makeScope($, run))).items,
    states: () => (JSON.parse(engine.files.get(asked) ?? '') as typeof page).rounds.map(({ state }) => state),
  }
}

/** The lines of an answer that name an item, in their order. */
const linesOf = (text: string): readonly string[] => text.split('\n').filter((line) => /^\d+\. "/.test(line))

/** Makes this open question one that was a finding before. */
const wasFinding = ({ files }: ReturnType<typeof deskOf>, id: string): void => {
  files.set(ledger, (files.get(ledger) ?? '').replace(`{"id":"${id}"`, `{"id":"${id}","class":"minor"`))
}

const brief = ({ item, answer, marked, note, replaces }: Ruling) => [item, answer, marked, note, replaces]

test('a page of 18 items with two marks gives 18 rulings and a line for each in its order, with its ruling', async () => {
  const kinds = Array.from({ length: 18 }, (_, index) => (index % 2 === 0 ? choose : approve))
  const desk = deskOf([asks(...kinds)])
  // So that no ruling has the number of its item.
  await desk.call('rule', { words: 'Make it calm.', reach: 'work' })
  const wording = 'Grüße, “quoted” & <plain>'
  const { text, exitCode } = await desk.send(1, '1 B', '2 as recommended', '3 as recommended', `4 text: ${wording}`, '5 to 18 as recommended')
  expect(exitCode).toBe(0)
  const { at: when, ...first } = desk.stored()[1] ?? { at: '' }
  expect(when).not.toBe('')
  expect(first).toEqual({
    number: 2,
    session: 'shop-1',
    question: 'Question 1?',
    options: ['Round', 'Square'],
    recommended: 'Round',
    answer: 'Square',
    reach: 'question',
    source: 'page',
    withdraws: null,
    sets: null,
    note: null,
    replaces: null,
    page: 'k3f2',
    round: 1,
    item: 1,
    marked: true,
  })
  const answers = kinds.map((_, index) => ({ 0: 'Square', 3: wording })[index] ?? (index % 2 === 0 ? 'Round' : 'fits'))
  expect(desk.stored().slice(1).map(brief)).toEqual(
    answers.map((answer, index) => [index + 1, answer, index === 0 || index === 3, null, null]),
  )
  expect(linesOf(text)).toEqual(
    answers.map((answer, index) => {
      const said = answersTexts.answered(answer, index === 0 || index === 3)
      const item = { number: index + 1, question: `Question ${String(index + 1)}?`, ruling: index + 2 }
      return answersTexts.item(item, said, null, false)
    }),
  )
  expect(text).toEndWith(`\n\n${answersTexts.reach}`)
  expect(desk.states()).toEqual(['answered'])
})

test('a block with one line that does not fit is refused whole, and each such line is named', async () => {
  const items = asks(choose, choose, approve, { ...choose, recommended: undefined as unknown as string })
  const recorded = ['1 B', '2 to 3 as recommended', '4 A']
  const cases: readonly (readonly [string, readonly string[], readonly string[]])[] = [
    ['a number that was not asked', ['1 B', '7 A'], [blockTexts.notAsked('7', 1)]],
    ['a run beyond the last', ['1 to 5 as recommended'], [blockTexts.notAsked('1 to 5', 1)]],
    ['a run that goes back', ['3 to 1 as recommended', '0 B'], [blockTexts.notAsked('3 to 1', 1), blockTexts.notAsked('0', 1)]],
    ['a letter the item has not', ['1 C', '2 BB'], [
      blockTexts.notAnAnswer(1, 'C', ['A', 'B', 'none']),
      blockTexts.notAnAnswer(2, 'BB', ['A', 'B', 'none']),
    ]],
    ['an answer of the other kind', ['1 fits', '3 A'], [
      blockTexts.notAnAnswer(1, 'fits', ['A', 'B', 'none']),
      blockTexts.notAnAnswer(3, 'A', ['fits', 'change', 'text']),
    ]],
    ['as recommended where nothing is', ['1 to 4 as recommended'], [blockTexts.notRecommended(4)]],
    ['one item twice', ['1 to 2 as recommended', '2 B', '3 fits', '3 note: why?'], [blockTexts.twice(2), blockTexts.twice(3)]],
    ['a line in no form, and a secret beside it', [`1 B: ${key}`, `${key} is mine`, '2 A'], [blockTexts.formless(2)]],
  ]
  for (const [name, lines, faults] of cases) {
    const desk = deskOf([items])
    await desk.send(1, ...recorded)
    const before = new Map(desk.files)
    expect(await desk.send(1, ...lines), name).toEqual({ text: answersTexts.faulty(faults), exitCode: 1 })
    expect(desk.files, name).toEqual(before)
  }

  const desk = deskOf([items])
  expect(await desk.send(2, '1 B')).toEqual({ text: answersTexts.noRound('k3f2', 2), exitCode: 1 })
  const unknown = await desk.call('answers', { block: 'orchestra answers zzzz round 1\n1 B' })
  expect(unknown).toEqual({ text: answersTexts.noPage('zzzz'), exitCode: 1 })
  // The call has one field, and what it holds has to be a block.
  for (const input of [{ page: 'k3f2', round: 1 }, { block: '1 B' }] as readonly JsonObject[]) {
    expect((await desk.call('answers', input)).exitCode).toBe(2)
  }
  expect([desk.files.get(rulings), desk.states()]).toEqual([undefined, ['waiting']])

  // The last line was cut off, so the items it named stay open.
  const { text, exitCode } = await desk.send(1, '1 B', '2 to 4 as rec')
  expect(exitCode).toBe(0)
  expect(desk.stored().map(brief)).toEqual([[1, 'Square', true, null, null]])
  expect((await desk.open()).map((one) => one.text)).toEqual(['Question 2?', 'Question 3?', 'Question 4?'])
  expect(linesOf(text).slice(1)).toEqual(
    [2, 3, 4].map((number) =>
      answersTexts.item({ number, question: `Question ${String(number)}?`, ruling: null }, answersTexts.missing, null, false),
    ),
  )
})

test('a later block adds only what it changes, and never outweighs what the person marked or said before', async () => {
  const desk = deskOf([asks(choose, choose, choose, choose, choose, { ...approve, entry: 'L-1' }, choose)], ['L-1'])
  // While the page is open.
  await desk.settleInChat('L-1', 'The mail is fine.')
  // The lines sent, the rulings added, what the answer says, and the questions that wait then, each with its note.
  const left = [1, 2, 4, 5].map((item) => [`Question ${String(item)}?`, undefined])
  const steps: readonly (readonly [string, readonly string[], readonly unknown[], string?, (readonly unknown[])?])[] = [
    [
      'the first',
      ['3 B', '7 A: because'],
      [[3, 'Square', true, null, null], [7, 'Round', true, 'because', null]],
      answersTexts.missing,
      left,
    ],
    [
      'all as recommended but one',
      ['1 to 4 as recommended', '5 B'],
      [[1, 'Round', false, null, null], [2, 'Round', false, null, null], [4, 'Round', false, null, null], [5, 'Square', true, null, null]],
      answersTexts.stands('Square', true),
    ],
    ['a note alone', ['3 note: why?'], [[3, 'Square', true, 'why?', 2]], answersTexts.stands('Square', true)],
    ['the first once more', ['3 B', '7 A: because'], []],
    ['the note once more', ['3 note: why?'], []],
    ['a further note', ['7 note: and?'], [[7, 'Round', true, 'because\nand?', 3]]],
    ['another answer', ['3 A'], [[3, 'Round', true, null, 8]]],
    ['a question that was settled', ['6 as recommended'], [], answersTexts.settledBy('The mail is fine.')],
    ['a mark on it, which takes the place of the word in the chat', ['6 change: shorter'], [[6, 'change', true, 'shorter', 1]]],
    ['a note that was changed', ['7 A: because it is'], [[7, 'Round', true, 'because it is', 9]]],
    ['a note that was taken away', ['7 A'], [[7, 'Round', true, null, 12]]],
    ['a note on what nobody marked', ['1 note: why?'], [], answersTexts.open, [['Question 1?', 'why?']]],
    ['a mark on the same', ['1 B', '2 A'], [[1, 'Square', true, null, 4], [2, 'Round', true, null, 5]]],
  ]
  for (const [name, lines, added, says, waiting = []] of steps) {
    const before = desk.files.get(rulings) ?? ''
    const count = desk.stored().length
    const { text, exitCode } = await desk.send(1, ...lines)
    expect([name, exitCode, desk.stored().slice(count).map(brief)]).toEqual([name, 0, added])
    expect(desk.files.get(rulings), name).toStartWith(before)
    if (says !== undefined) expect(text, name).toContain(says)
    expect([name, (await desk.open()).map((one) => [one.text, one.note])]).toEqual([name, waiting])
  }
})

test('an answer given in the chat behind the page stands when the page is sent again, and a new mark takes its place', async () => {
  const desk = deskOf([asks({ ...choose, entry: 'L-1' }, choose, choose)], ['L-1'])
  await desk.send(1, '1 B', '2 B', '3 note: why?')
  const words = 'No, leave it as it was.'
  await desk.call('rule', { question: 'Question 2?', words, reach: 'question' })
  // The page goes on naming what nobody marked as recommended.
  await desk.call('rule', { question: 'Question 3?', words, reach: 'question' })
  const { text } = await desk.send(1, '1 B', '2 B', '3 as recommended')
  expect(desk.stored().map(({ item, answer }) => [item, answer])).toEqual([[1, 'Square'], [2, 'Square'], [undefined, words], [undefined, words]])
  const item = (number: number, ruling: number | null) => ({ number, question: `Question ${String(number)}?`, ruling })
  expect(linesOf(text)).toEqual([
    answersTexts.item(item(1, 1), answersTexts.answered('Square', true), null, false),
    answersTexts.item(item(2, 3), answersTexts.outdated('Square', words), null, false),
    answersTexts.item(item(3, 4), answersTexts.settledBy(words), null, false),
  ])
  // Its note had left it open.
  expect(await desk.open()).toEqual([])
  await desk.send(1, '1 B', '2 A', '3 as recommended')
  expect(desk.stored().slice(4).map(brief)).toEqual([[2, 'Round', true, null, 3]])
})

test('an answer that was taken back comes back with no page that is sent once more, and a note or a new mark counts', async () => {
  const back = { words: 'No, let me think.', withdraw: 1 }
  const first = { number: 1, question: 'Question 1?', ruling: null }
  const [taken, asksBack] = [
    answersTexts.item(first, answersTexts.takenBack, null, false),
    answersTexts.item(first, answersTexts.open, 'And oval?', false),
  ]
  const kinds = [{ name: 'in the ledger', item: { ...choose, entry: 'L-1' }, ids: ['L-1'] }, { name: 'in no entry', item: choose, ids: [] }]
  for (const { name, item, ids } of kinds) {
    for (const line of ['1 as recommended', '1 B']) {
      const desk = deskOf([asks(item, choose)], ids)
      const ofFirst = () => desk.stored().filter((one) => one.item === 1).slice(1).map(brief)
      await desk.send(1, line, '2 as recommended')
      expect((await desk.call('rule', back)).exitCode).toBe(0)
      for (const time of ['once', 'twice']) {
        const { text } = await desk.send(1, line, '2 B')
        const open = (await desk.open()).map((one) => one.text)
        expect([name, line, time, linesOf(text)[0], ofFirst(), open]).toEqual([name, line, time, taken, [], ['Question 1?']])
      }
      expect(linesOf((await desk.send(1, '1 note: And oval?', '2 B')).text)[0]).toBe(asksBack)
      expect(await desk.open()).toMatchObject([{ text: 'Question 1?', note: 'And oval?' }])
      await desk.send(1, '1 A', '2 B')
      expect([name, line, ofFirst(), await desk.open()]).toEqual([name, line, [[1, 'Round', true, null, null]], []])
    }
  }
})

test('an answer that took the place of another, or was given in the chat, stays taken back when the page is sent again', async () => {
  const withdraw = async (desk: ReturnType<typeof deskOf>, number: number): Promise<void> => {
    expect((await desk.call('rule', { words: 'No, let me think.', withdraw: number })).exitCode).toBe(0)
  }
  const cases: readonly { readonly name: string; readonly line: string; readonly before: (desk: ReturnType<typeof deskOf>) => Promise<unknown> }[] = [
    {
      name: 'a mark in the place of the recommendation that closed the question',
      line: '1 B',
      before: async (desk) => {
        await desk.send(1, '1 as recommended')
        await desk.send(1, '1 B')
        await withdraw(desk, 2)
      },
    },
    {
      name: 'words in the chat that closed the question a note had opened',
      line: '1 as recommended',
      before: async (desk) => {
        await desk.send(1, '1 note: And oval?')
        await desk.settleInChat('L-1', 'Oval.')
        await withdraw(desk, 1)
      },
    },
    {
      name: 'words in the chat that name the question',
      line: '1 as recommended',
      before: async (desk) => {
        await desk.call('rule', { question: 'Question 1?', words: 'Oval.', reach: 'question' })
        await withdraw(desk, 1)
      },
    },
  ]
  for (const { name, line, before } of cases) {
    for (const item of [choose, { ...choose, entry: 'L-1' }]) {
      const desk = deskOf([asks(item)], item === choose ? [] : ['L-1'])
      await before(desk)
      const count = desk.stored().length
      for (const time of ['once', 'twice']) {
        const { text } = await desk.send(1, line)
        expect([name, time, text.includes(answersTexts.takenBack), desk.stored().length]).toEqual([name, time, true, count])
        expect([name, time, (await desk.open()).length]).toEqual([name, time, 1])
      }
    }
  }
})

test('a word in the chat that says more than the answer to one item goes on counting once that item is marked', async () => {
  const items = asks({ ...choose, entry: 'L-1' }, { ...choose, entry: 'L-2' }, choose)
  const sets = { usageStopPercent: 70 }
  for (const [name, word, closed] of [
    ['it closed two questions', { words: 'Square for both.', reach: 'question' }, ['L-1', 'L-2']],
    ['it holds a setting', { words: 'Square, and stop at 70 percent.', reach: 'work', sets }, ['L-1']],
    ['it ended the page', { words: 'Square for all.', reach: 'question', page: 'k3f2' }, ['L-1']],
  ] as readonly (readonly [string, JsonObject, readonly string[]])[]) {
    const desk = deskOf([items], ['L-1', 'L-2'])
    const rest = async () => linesOf((await desk.send(1, '1 A', '2 to 3 as recommended')).text)[1]
    await desk.call('rule', word)
    await desk.call('settle', { close: closed.map((id) => ({ id, how: 'ruled', evidence: 'ruling 1' })) })
    const before = await rest()
    const [own] = desk.stored().filter(({ item }) => item === 1)
    expect([name, own && brief(own)]).toEqual([name, [1, 'Round', true, null, null]])
    const standing = standingRulings(desk.stored()).map(({ ruling }) => ruling)
    expect([name, standing[0]?.number, standing[0]?.sets]).toEqual([name, 1, word.sets ?? null])
    expect([name, await rest()]).toEqual([name, before])
    // Once the mark is taken back, what was said before it stands.
    await desk.call('rule', { words: 'Not that.', withdraw: own?.number ?? 0 })
    const count = desk.stored().length
    const { text } = await desk.send(1, '1 A')
    expect([name, desk.stored().length, linesOf(text)[0]]).toEqual([name, count, expect.stringContaining(answersTexts.settledBy(word.words as string))])
  }
})

test('a page that is sent after the person answered it in the chat records nothing against their words', async () => {
  const items = asks(approve, choose)
  const item = (number: number, ruling: number | null) => ({ number, question: `Question ${String(number)}?`, ruling })
  const quoted = 'Page k3f2: 1. Question 1?'
  const no = 'No: change the mail, and take the square one.'
  const unclear = (number: number, ruling: number, words: string) => answersTexts.item(item(number, null), answersTexts.unclear(ruling, words), null, false)

  // Quoted with the page's name, the question is still the item's.
  const named = deskOf([items])
  await named.call('rule', { question: quoted, words: 'change', reach: 'question' })
  const first = await named.send(1, '1 to 2 as recommended')
  expect(named.stored().map(brief)).toEqual([[undefined, 'change', undefined, null, null], [2, 'Round', false, null, null]])
  expect(linesOf(first.text)[0]).toBe(answersTexts.item(item(1, 1), answersTexts.settledBy('change'), null, false))

  // Words that ended the page and say of no item that they mean it, in one call or two.
  for (const way of ['one', 'two']) {
    const whole = deskOf([items])
    if (way === 'one') await whole.call('rule', { words: no, page: 'k3f2', reach: 'question' })
    else for (const input of [{ words: no, reach: 'question' }, { number: 1, page: 'k3f2' }] as readonly JsonObject[]) await whole.call('rule', input)
    expect([way, whole.states()]).toEqual([way, ['answered']])
    const { text } = await whole.send(1, '1 to 2 as recommended')
    expect([way, whole.stored().length, linesOf(text)]).toEqual([way, 1, [unclear(1, 1, no), unclear(2, 1, no)]])
    // What they marked is an answer of its own, and says nothing of the other item, also when it comes twice.
    for (const time of ['once', 'twice']) {
      const marked = await whole.send(1, '1 as recommended', '2 B')
      expect([way, time, whole.stored().slice(1).map(brief)]).toEqual([way, time, [[2, 'Square', true, null, null]]])
      expect(linesOf(marked.text)).toEqual([unclear(1, 1, no), answersTexts.item(item(2, 2), answersTexts.answered('Square', true), null, false)])
    }
  }

  // Two items quoted at once, and an answer that came behind the page's own.
  const both = deskOf([items])
  await both.call('rule', { question: 'Page k3f2: 1. Question 1? 2. Question 2?', words: no, reach: 'question' })
  expect(linesOf((await both.send(1, '1 to 2 as recommended')).text)).toEqual([unclear(1, 1, no), unclear(2, 1, no)])
  const after = deskOf([items])
  await after.send(1, '1 as recommended', '2 B')
  const words = 'Round after all.'
  await after.call('rule', { question: 'Page k3f2: 2. Question 2?', words, reach: 'question' })
  const again = await after.send(1, '1 as recommended', '2 B')
  expect(after.stored()).toHaveLength(3)
  expect(linesOf(again.text)[1]).toBe(answersTexts.item(item(2, 3), answersTexts.outdated('Square', words), null, false))

  // Words about the work that no page is named for, while the page waits, keep no answer of it back.
  const other = deskOf([items])
  await other.call('rule', { words: 'Go on.', reach: 'question' })
  await other.send(1, '1 as recommended')
  await other.send(1, '1 to 2 as recommended')
  expect(other.stored()).toHaveLength(3)
  // Nor where the first block asked back on a question that stood in the ledger before the page.
  const back = deskOf([asks({ ...choose, entry: 'L-1' })], ['L-1'])
  await back.call('rule', { words: 'Use euros everywhere.', reach: 'work' })
  await back.send(1, '1 note: Does it cost more?')
  await back.send(1, '1 as recommended')
  expect(back.stored().map(({ answer }) => answer)).toEqual(['Use euros everywhere.', 'Round'])
  // Nor where they said it between the two.
  const between = deskOf([asks({ ...choose, entry: 'L-1' })], ['L-1'])
  await between.send(1, '1 note: Does it cost more?')
  await between.call('rule', { words: 'Use euros everywhere.', reach: 'work' })
  await between.send(1, '1 as recommended')
  expect(between.stored().map(({ answer }) => answer)).toEqual(['Use euros everywhere.', 'Round'])

  // The words that ended the page hold for the rest of it too where they closed one of its questions, before or after.
  type Calls = readonly { readonly name: string; readonly input: JsonObject }[]
  const closing: Calls = [
    { name: 'rule', input: { words: no, page: 'k3f2', reach: 'question' } },
    { name: 'settle', input: { close: [{ id: 'L-1', how: 'ruled', evidence: 'ruling 1' }] } },
  ]
  const pageLast: Calls = [{ name: 'rule', input: { words: no, reach: 'question' } }, ...closing.slice(1), { name: 'rule', input: { number: 1, page: 'k3f2' } }]
  for (const calls of [closing, pageLast]) {
    const partly = deskOf([asks({ ...approve, entry: 'L-1' }, choose)], ['L-1'])
    for (const { name, input } of calls) expect([name, (await partly.call(name, input)).exitCode]).toEqual([name, 0])
    // What they add once the page has ended stands in no way of that.
    await partly.call('rule', { words: 'And be quick.', reach: 'question' })
    const { text } = await partly.send(1, '1 to 2 as recommended')
    expect([partly.stored().length, linesOf(text)[1]]).toEqual([2, unclear(2, 1, no)])
  }
  // Words that ended the page hold for a question they asked back on afterwards, whether it stood in the ledger or not.
  for (const first of [{ ...choose, entry: 'L-1' }, choose]) {
    const ended = deskOf([asks(first, choose)], ['L-1'])
    await ended.call('rule', { words: no, page: 'k3f2', reach: 'question' })
    await ended.send(1, '1 note: Does it cost more?', '2 as recommended')
    const { text } = await ended.send(1, '1 to 2 as recommended')
    expect([first, ended.stored().length, linesOf(text)]).toEqual([first, 1, [unclear(1, 1, no), unclear(2, 1, no)]])
  }
})

test('a block of an older round is taken but for what a later round asks anew, and names what may rest on the old answer', async () => {
  const first = asks({ ...choose, entry: 'L-1' }, choose, choose, { ...choose, entry: 'L-2' })
  // Item 3 has no entry in either round, so its words tell that it is the same.
  const desk = deskOf([first, asks({ ...approve, question: 'New?' }, { ...choose, question: 'Question 3?' })], ['L-1', 'L-2'])
  await desk.settleInChat('L-2', 'Round.')
  const { text, exitCode } = await desk.send(1, '1 B', '2 as recommended', '3 B', '4 B')
  expect(exitCode).toBe(0)
  expect(desk.stored().slice(1).map(brief)).toEqual([
    [1, 'Square', true, null, null],
    [2, 'Round', false, null, null],
    [4, 'Square', true, null, 1],
  ])
  const [opened = '', , third = '', fourth = ''] = linesOf(text)
  expect([third.includes('round 1'), third.includes('round 2'), third.includes('"Square"')]).toEqual([true, true, true])
  expect([opened, fourth].map((line) => line.includes(answersTexts.builtAfter(2)))).toEqual([false, true])
  expect(desk.states()).toEqual(['answered', 'waiting'])
  const changed = await desk.send(1, '1 B', '2 B', '3 as recommended', '4 B')
  expect(desk.stored().slice(4).map(brief)).toEqual([[2, 'Square', true, null, 3]])
  expect(linesOf(changed.text).map((line) => line.includes(answersTexts.builtAfter(2)))).toEqual([false, true, false, false])

  const again = deskOf([asks({ ...choose, entry: 'L-1' }), asks({ ...choose, question: 'In other words?', entry: 'L-1' })], ['L-1'])
  await again.send(1, '1 B')
  expect([again.stored(), (await again.open()).length]).toEqual([[], 1])

  // The answer closed the entry, so the next page asks the question under another one or none, and may show a note below it.
  const changes = deskOf([asks({ ...approve, entry: 'L-1' })], ['L-1'])
  await changes.send(1, '1 change')
  const page = JSON.parse(changes.files.get(asked) ?? '') as { rounds: readonly JsonObject[] }
  const next = { round: 2, at, state: 'waiting', items: asks({ ...approve, question: 'Question 1?\nYou said: shorter.' }) }
  changes.files.set(asked, JSON.stringify({ ...page, rounds: [...page.rounds, next] }))
  const late = await changes.send(1, '1 fits')
  expect(changes.stored().map(brief)).toEqual([[1, 'change', true, null, null]])
  expect(late.text).toContain(answersTexts.anew(1, 2, 'fits'))
})

test('an answered question is closed by its ruling, and one with a note alone stays open and holds the note', async () => {
  const desk = deskOf([asks({ ...choose, entry: 'L-1' }, { ...approve, entry: 'L-2' }, { ...choose, entry: 'L-3' }, choose)], ['L-1', 'L-2', 'L-3'])
  const lines = ['1 B', '2 as recommended', '3 note: does this\\nadd work?', '4 note: why?']
  wasFinding(desk, 'L-1')
  for (const time of ['once', 'once more']) {
    const { text, exitCode } = await desk.send(1, ...lines)
    expect([exitCode, desk.stored().length]).toEqual([0, 2])
    // Its entry is closed now, so nothing else says that something may be to build.
    expect([time, text.includes(dialogTexts.finding('L-1', 1))]).toEqual([time, time === 'once'])
    expect(text).not.toContain('L-2 was a finding')
    // Behind the number of each item stands that of its ruling, also where the block comes again.
    expect(text).toContain('1. "Question 1?" (ruling 1): "Square", marked.\n2. "Question 2?" (ruling 2): ')
    const third = { number: 3, question: 'Question 3?', ruling: null }
    expect(linesOf(text)[2]).toBe(answersTexts.item(third, answersTexts.open, 'does this\nadd work?', false))
    expect(await desk.open()).toMatchObject([
      { id: 'L-3', text: 'L-3?', options: ['Round', 'Square'], recommended: 'Round', note: 'does this\nadd work?' },
      { id: 'L-4', text: 'Question 4?', note: 'why?' },
    ])
  }
  // The project's list is for what an ended work leaves.
  expect([...desk.files.keys()].filter((path) => path.includes('/waiting/'))).toEqual([])
  const closes = (desk.files.get(ledger) ?? '').split('\n').filter((line) => line.includes('"close"'))
  expect(closes.map((line) => (JSON.parse(line) as { evidence: string }).evidence)).toEqual(['ruling 1', 'ruling 2'])

  // Answered in the chat since, so the same block opens neither again: the one the item names, and the one its note opened.
  await desk.settleInChat('L-3', 'No, it does not.')
  await desk.settleInChat('L-4', 'Round it is.')
  const { text } = await desk.send(1, ...lines)
  const said = ['No, it does not.', 'Round it is.'].map(answersTexts.settledBy)
  expect(linesOf(text).slice(2).map((line, place) => line.includes(said[place] ?? 'none'))).toEqual([true, true])
  expect([await desk.open(), desk.stored().length]).toEqual([[], 4])
})

/** The question L-1 of a page's first item, asked about a finding that "Square" leaves as it is. */
const leaving = () => {
  const desk = deskOf([asks({ ...choose, entry: 'L-1' }, choose)])
  // Whoever shows the plan asks who is at work.
  Object.assign(desk.$, { agent: { list: () => Promise.resolve([]) } })
  const found = { event: 'open', kind: 'finding', text: 'The sum is off.', holder: 'coordinator', class: 'important', harm: 'Loss.', likelihood: 'low' }
  const question = { event: 'change', kind: 'question', text: 'Which shape?', holder: 'person', options: ['Round', 'Square'], recommended: 'Round', leaves: 'Square' }
  desk.files.set(ledger, [found, question].map((line) => `${JSON.stringify({ id: 'L-1', at, ...line })}\n`).join(''))
  const entries = async () => (await readOpen(desk.$, await makeScope(desk.$, run))).items.filter(({ id }) => id === 'L-1')
  return { ...desk, entries, left: (ruling: number) => ({ id: 'L-1', kind: 'finding', text: 'The sum is off.', holder: 'person', ruling }) }
}

test('a finding that an answer on a page leaves as it is stays open by that ruling, and closes once a later block answers otherwise', async () => {
  const { send, entries, left, files, call } = leaving()
  files.set(`${data}/shop/request.md`, '')
  const asksFor = async (ruling: number) => (await call('plan-show', {})).text.includes(`ruling ${String(ruling)}`)
  for (const time of ['once', 'once more']) {
    const { text, exitCode } = await send(1, '1 B', '2 A')
    expect([time, exitCode, await entries()]).toMatchObject([time, 0, [left(1)]])
    expect(text).not.toContain('was a finding')
  }
  expect(await asksFor(1)).toBe(false)
  // The same option with a note is another ruling, and what the note asks for stands in no entry.
  await send(1, '1 B: but say so in the readme', '2 A')
  expect([await entries(), await asksFor(3)]).toMatchObject([[left(3)], true])
  const { text } = await send(1, '1 A', '2 A')
  expect([await entries(), text.includes(dialogTexts.finding('L-1', 4))]).toEqual([[], true])
  // Behind the answer that took the place of the first, the plan is asked for what is to be built.
  expect(await asksFor(4)).toBe(true)
})

test('a finding that was given to an item after the person had left it is not taken from it by the old block', async () => {
  const { send, entries, $ } = leaving()
  await send(1, '1 B', '2 A')
  await changeEntry($, await makeScope($, run), 'L-1', { item: 'S1', holder: 'coordinator', ruling: null })
  for (const line of ['1 B', '1 A']) {
    await send(1, line, '2 A')
    expect(await entries()).toMatchObject([{ kind: 'finding', item: 'S1', holder: 'coordinator' }])
  }
})

test("a finding left as it is once its work has ended stands in the project's list as that", async () => {
  const { send, entries, left, files, $ } = leaving()
  const scope = await makeScope($, run)
  await leaveOpen($, scope, 'shop', await entries())
  const record = `${data}/shop/work.json`
  files.set(record, (files.get(record) ?? '').replace('"end":null', `"end":{"at":"${at}","how":"done"}`))
  const path = `${await waitingPlace($, scope.place)}/shop-L-1.json`
  // The second time as where the call was cut off before it came to the list.
  for (const time of ['once', 'once more']) {
    expect([time, (await send(1, '1 B', '2 A')).exitCode]).toEqual([time, 0])
    expect([time, await entries(), JSON.parse(files.get(path) ?? '{}')]).toMatchObject([time, [left(1)], left(1)])
    files.delete(path)
  }
})

test('of several items in the same words each has a question of its own, and a later round asks only the one it shows again', async () => {
  const fits = (more: JsonObject): JsonObject => ({ ...approve, question: 'Does it fit?', ...more })
  const [mail, bill, sign] = ['The mail', 'The bill', 'The sign'].map((short) => fits({ short, line: 'As it is sent.' }))
  if (mail === undefined || bill === undefined || sign === undefined) throw new Error('no item')
  const desk = deskOf([asks(mail, bill)])
  await desk.send(1, '1 note: why?', '2 note: how?')
  const words = (number: number, short: string) => answersTexts.ofItem({ page: 'k3f2', round: 1, number, short }, 'Does it fit?')
  const open = [{ id: 'L-1', text: words(1, 'The mail'), note: 'why?' }, { id: 'L-2', text: words(2, 'The bill'), note: 'how?' }]
  expect(await desk.open()).toMatchObject(open)
  await desk.send(1, '1 fits')
  expect(await desk.open()).toMatchObject(open.slice(1))
  await desk.send(1, '1 fits', '2 as recommended')
  expect([desk.stored().map(brief), await desk.open()]).toEqual([
    [[1, 'fits', true, null, null], [2, 'fits', false, null, null]],
    [],
  ])

  // By all but its entry it is the mail.
  const named = { ...mail, entry: 'L-1' }
  const rounds: readonly (readonly [string, readonly JsonObject[], readonly JsonObject[], readonly number[]])[] = [
    ['the second, with a new line below it', [mail, bill, sign], [{ ...bill, line: 'It is shorter now.' }], [1, 3]],
    ['the second, by its entry alone', [mail, { ...bill, entry: 'L-1' }, sign], [named], [1, 3]],
    ['two of the three', [mail, bill, sign], [sign, mail], [2]],
    ['all of them in new words below', [mail, bill], [{ ...named, entry: undefined as unknown as string }, fits({ line: 'It is new.' })], []],
    // Nothing says which it is.
    ['one that is like each', [fits({}), fits({})], [fits({})], [1, 2]],
  ]
  for (const [name, first, second, recorded] of rounds) {
    const twice = deskOf([asks(...first), asks(...second)], ['L-1'])
    await twice.send(1, ...first.map((_, index) => `${String(index + 1)} change`))
    expect([name, twice.stored().map(({ item }) => item)]).toEqual([name, recorded])
  }
})

test("once the work has ended, an answered question leaves the project's list too, and a note alone stands in it", async () => {
  const items = asks({ ...choose, entry: 'L-1' }, { ...approve, entry: 'L-2' }, choose)
  const desk = deskOf([items], ['L-1', 'L-2'])
  const { $, files } = desk
  const list = await waitingPlace($, (await makeScope($, run)).place)
  await leaveOpen($, await makeScope($, run), 'shop', await desk.open())
  const record = `${data}/shop/work.json`
  files.set(record, (files.get(record) ?? '').replace('"end":null', `"end":{"at":"${at}","how":"done"}`))
  const listed = () =>
    [...files]
      .filter(([path]) => path.startsWith(list))
      .map(([path, text]) => [path.slice(list.length + 1), (JSON.parse(text) as { note?: string }).note])

  wasFinding(desk, 'L-1')
  const { text, exitCode } = await desk.send(1, '1 B', '2 note: why?', '3 note: how?')
  expect([exitCode, desk.stored().map(brief)]).toEqual([0, [[1, 'Square', true, null, null]]])
  // No ruling of an ended work can be widened, and its plan takes no requirement.
  expect(text).not.toContain(answersTexts.reach)
  expect(text).not.toContain('was a finding')
  expect(listed()).toEqual([['shop-L-2.json', 'why?'], ['shop-L-3.json', 'how?']])

  desk.holdFile(ledger, 'EBUSY', Infinity)
  expect((await desk.send(1, '1 B', '2 fits', '3 A')).exitCode).toBe(1)
  desk.holdFile(ledger, 'EBUSY', 0)
  // The ledger is written first, so a call that is cut off leaves the file, which the same block once more takes away.
  const [path, held] = [...files].find(([one]) => one.endsWith('/shop-L-2.json')) ?? ['', '']
  for (const time of ['at first', 'once more']) {
    expect([time, (await desk.send(1, '1 B', '2 fits', '3 A')).exitCode]).toEqual([time, 0])
    expect([time, listed(), await desk.open(), desk.stored().length]).toEqual([time, [], [], 3])
    files.set(path, held)
  }
})

test('a damaged line of the ledger settles no question', async () => {
  const desk = deskOf([asks({ ...choose, entry: 'L-1' })], ['L-1'])
  // Nor does a ruling on the first item of another page, or of another round.
  const other = {
    ...{ number: 1, at, session: 'shop-1', question: 'Which?', options: [], recommended: null, answer: 'Square' },
    ...{ reach: 'question', source: 'page', withdraws: null, sets: null, note: null, replaces: null },
    ...{ page: 'aaaa', round: 1, item: 1, marked: true },
  }
  const others = [other, { ...other, number: 2, page: 'k3f2', round: 2 }]
  desk.files.set(rulings, others.map((one) => `${JSON.stringify(one)}\n`).join(''))
  desk.files.set(ledger, '{"id": "L-1",\n')
  await desk.send(1, '1 as recommended')
  expect(desk.stored().slice(2).map(brief)).toEqual([[1, 'Round', false, null, null]])
})

test('an answer from before the page settles none of it', async () => {
  const desk = deskOf([asks(choose)], ['L-1'])
  const close = { id: 'L-1', at: '2025-01-01T03:04:05+00:00', event: 'close', how: 'ruled', evidence: 'ruling 1' }
  const opened = (desk.files.get(ledger) ?? '').replace('L-1?', 'Question 1?')
  desk.files.set(ledger, `${opened}${JSON.stringify(close)}\n`)
  await desk.send(1, '1 as recommended')
  expect(desk.stored().map(brief)).toEqual([[1, 'Round', false, null, null]])
})

test('a secret in an answer reaches no file and no answer, which names the item and says it once', async () => {
  const desk = deskOf([asks(choose, approve, choose)])
  const lines = [`1 B: it is ${key}`, `2 text: Log in with ${key}.`, '3 as recommended']
  for (const time of ['once', 'once more']) {
    const { text } = await desk.send(1, ...lines)
    expect(text, time).not.toContain(key)
    expect(text.split(secretStrings.notKept)).toHaveLength(2)
    expect(linesOf(text).map((line) => line.includes('looked like a secret and was not kept'))).toEqual([true, true, false])
    expect([...desk.files.values()].join('\n')).not.toContain(key)
    expect(desk.stored()).toHaveLength(3)
  }
})

test('whichever write is cut off, the same block once more makes good what is missing, and two at once are one', async () => {
  const whole = async (desk: ReturnType<typeof deskOf>) => [desk.stored().map(brief), await desk.open(), desk.states()]
  const make = () => deskOf([asks({ ...choose, entry: 'L-1' }, approve)], ['L-1'])
  const lines = ['1 B', '2 as recommended']
  const once = make()
  await once.send(1, ...lines)
  const wanted = await whole(once)
  expect(wanted.slice(1)).toEqual([[], ['answered']])

  for (const [path, stored] of [[rulings, 0], [ledger, 2], [asked, 2]] as const) {
    const desk = make()
    desk.holdFile(path, 'EBUSY', Infinity)
    const { text, exitCode } = await desk.send(1, ...lines)
    expect([path, exitCode, text.includes(path), desk.stored().length]).toEqual([path, 1, true, stored])
    expect(text.startsWith('Nothing was recorded.')).toBe(stored === 0)
    expect([path, desk.states()]).toEqual([path, ['waiting']])
    desk.holdFile(path, 'EBUSY', 0)
    expect((await desk.send(1, ...lines)).exitCode).toBe(0)
    expect([path, await whole(desk)]).toEqual([path, wanted])
  }

  // With notes alone no question is closed, so the first write to the ledger is the one that leaves them open.
  const noted = make()
  noted.holdFile(ledger, 'EBUSY', Infinity)
  expect((await noted.send(1, '1 note: why?', '2 note: how?')).exitCode).toBe(1)

  const twice = make()
  // As the handler of a prompt calls it, for each of two taps.
  const scope = await makeScope(twice.$, run)
  const tapped = findBlock(['orchestra answers k3f2 round 1', ...lines].join('\n'))
  if (tapped !== null) await Promise.all([1, 2].map(() => recordAnswers(twice.$, scope, tapped)))
  expect(await whole(twice)).toEqual(wanted)
  expect(faultsIn(twice)).toEqual([])
})
