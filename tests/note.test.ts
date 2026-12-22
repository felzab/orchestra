// What `note` files, and the page `end` makes of it for the next session.
import type { EngineInterface } from 'claude-code'
import { expect, test } from 'claude-code/testing'
import { standingNotes } from '../mod/core/noted.ts'
import { asLogLine, type PlannedSession, type Work } from '../mod/core/records.ts'
import { parseLines } from '../mod/core/segments.ts'
import type { Answer, JsonObject } from '../mod/core/types.ts'
import { answerCall } from '../mod/ops/do.ts'
import { noteParts } from '../mod/ops/end-note.ts'
import { end } from '../mod/ops/end.ts'
import { note } from '../mod/ops/note.ts'
import { endTexts } from '../mod/text/end.ts'
import { noteTexts } from '../mod/text/note.ts'
import { secretStrings } from '../mod/text/secrets.ts'
import { callOf, data, inProject, makeCaller, me, recorded, run, worked } from './caller.ts'

const shop = `${data}/shop`
const log = `${shop}/log/0001.jsonl`
const page = `${shop}/notes/shop-1.md`

/** A project in whose session `shop-1` this conversation works, with `shop-2` planned behind it unless it is the last. */
function project({ isLast = false, ...change }: Partial<Work['sessions'][0]> & { readonly isLast?: boolean } = {}) {
  const next: PlannedSession = { number: 2, name: 'shop-2', state: 'planned', specification: null, preconditions: [] }
  const mine = worked(me, { conversations: [{ id: me, title: null, since: recorded.createdAt }], ...change })
  const plan = JSON.stringify({ format: 1, sessions: isLast ? [] : [next] })
  const engine = inProject(makeCaller({ files: { ...mine.files, [`${shop}/plan.json`]: plan } }))
  const $ = { ...engine.$, agent: { list: () => Promise.resolve([]) } } as unknown as EngineInterface
  const { files } = engine
  const call = (name: string, input: JsonObject = {}): Promise<Answer> =>
    answerCall($, { operations: [note($), end($, noteParts($), [])], holds: [] }, callOf(name, 'coordinator', input), {
      ...run,
    })
  return {
    files,
    note: (kind: string, text: string, more: JsonObject = {}) => call('note', { kind, text, ...more }),
    end: () => call('end'),
    noted: () =>
      parseLines(log, files.get(log) ?? '', asLogLine, Infinity).items.filter(({ kind }) => kind === 'noted'),
  }
}

const mishap = { mechanism: 'Two agents ran it at once.', cost: 'An hour.', rule: 'One suite at a time.' }
const rejected = { reason: 'It needs a server.', reopenedBy: 'A free server.' }

test('each kind is filed with its fields under the next number, and an entry without them is refused by the field', async () => {
  const { note, noted } = project()
  // Put together as the test runs, so that no scanner takes this file for a leak.
  const key = ['ghp', 'Zq7Rw2Lx9Tb4'.repeat(3)].join('_')
  const filed: readonly (readonly [string, JsonObject])[] = [
    ['most-important', {}],
    ['mishap', mishap],
    ['rejected', rejected],
    ['by-hand', {}],
    ['unasked', {}],
  ]
  for (const [index, [kind, more]] of filed.entries()) {
    const number = index + 1
    expect(await note(kind, `It used ${key}.`, more)).toEqual({
      exitCode: 0,
      text: `${noteTexts.noted(number, undefined)}\n\n${secretStrings.notKept} ${noteTexts.maskedIn(['text'])}`,
    })
    const text = `It used ${secretStrings.removed}.`
    expect(noted().slice(index)).toEqual([
      { at: expect.any(String), kind: 'noted', session: 'shop-1', conversation: me, number, note: kind, text, ...more },
    ])
  }
  const refused: readonly (readonly [string, JsonObject, string])[] = [
    ['mishap', { mechanism: 'Two at once.', cost: 'An hour.' }, noteTexts.missing('mishap', 'rule')],
    ['rejected', { reason: 'It needs a server.' }, noteTexts.missing('rejected', 'reopenedBy')],
    ['unasked', { cost: 'An hour.' }, noteTexts.foreign('unasked', 'cost')],
    ['lesson', {}, '"kind" takes most-important, mishap, rejected, by-hand or unasked'],
  ]
  for (const [kind, more, why] of refused) {
    expect([kind, await note(kind, 'It happened.', more)]).toEqual([
      kind,
      { exitCode: 2, text: expect.stringContaining(why) },
    ])
  }
  expect(noted()).toHaveLength(filed.length)
})

test('the numbers go on over the work, and only an entry of this session that still stands is replaced', async () => {
  const { note, noted, files } = project()
  const earlier = { at: recorded.createdAt, kind: 'noted', session: 'shop-0', conversation: me }
  files.set(log, `${JSON.stringify({ ...earlier, number: 1, note: 'unasked', text: 'Of an earlier session.' })}\n`)
  await note('unasked', 'One.')
  await note('unasked', 'Two.')
  expect(await note('unasked', 'Three.', { replaces: 2 })).toEqual({ exitCode: 0, text: noteTexts.noted(4, 2) })
  for (const replaces of [1, 2, 9]) {
    expect(await note('unasked', 'Four.', { replaces })).toEqual({
      exitCode: 1,
      text: noteTexts.notStanding(replaces, [3, 4]),
    })
  }
  expect(noted().map(({ number, text }) => [number, text])).toEqual([
    [1, 'Of an earlier session.'],
    [2, 'One.'],
    [3, 'Two.'],
    [4, 'Three.'],
  ])
})

test('nothing is noted once the session has ended, nor where a line of the log cannot be read', async () => {
  const over = project({ end: recorded.createdAt })
  expect(await over.note('unasked', 'One.')).toEqual({ exitCode: 1, text: noteTexts.noSession })
  // Such a line may hold the highest number.
  const broken = project()
  broken.files.set(log, '{\n')
  expect(await broken.note('unasked', 'One.')).toEqual({ exitCode: 1, text: expect.stringContaining(`${log}, line 1,`) })
  expect([over.files.get(log), broken.files.get(log)]).toEqual([undefined, '{\n'])
})

test('the page holds each entry once under its kind, and what was done unasked is left for the handback', async () => {
  const one = project()
  await one.note('unasked', 'The label was mended.')
  await one.note('by-hand', 'land: merged by hand, commit 0a1b2c3.')
  await one.note('mishap', 'The suite was red.', mishap)
  await one.note('most-important', 'The till is slow.')
  await one.note('rejected', 'A queue.', rejected)
  await one.note('most-important', 'The till is slow on Windows alone.', { replaces: 4 })
  await one.note('most-important', 'The key of the shop is new.')
  expect(await one.end()).toEqual({ exitCode: 0, text: endTexts.ended('shop-1') })
  expect(one.files.get(page)).toBe(
    [
      '# What shop-1 leaves for the next session',
      '',
      '## Most important',
      '',
      '- Entry 6: The till is slow on Windows alone.',
      '- Entry 7: The key of the shop is new.',
      '',
      '## What went wrong',
      '',
      '- Entry 3: The suite was red.',
      '  - How it came about: Two agents ran it at once.',
      '  - What it cost: An hour.',
      '  - The rule it leaves: One suite at a time.',
      '',
      '## Ways not taken',
      '',
      '- Entry 5: A queue.',
      '  - Why: It needs a server.',
      '  - What would reopen it: A free server.',
      '',
      '## Done by hand',
      '',
      '- Entry 2: land: merged by hand, commit 0a1b2c3.',
      '',
    ].join('\n'),
  )
  expect(standingNotes(one.noted(), 'shop-1').filter((entry) => entry.note === 'unasked')).toMatchObject([
    { number: 1, text: 'The label was mended.' },
  ])
})

test('a page over 6,000 bytes keeps the session open until its longest entry is replaced by a shorter one', async () => {
  const sizeOf = (text = ''): number => new TextEncoder().encode(text).length
  /** A session with a short entry, a long one and one of the given words. */
  const withWords = async (words: string) => {
    const one = project()
    await one.note('by-hand', 'Short.')
    await one.note('by-hand', 'b'.repeat(2000))
    await one.note('by-hand', words)
    return { ...one, answer: await one.end() }
  }
  const short = await withWords('a')
  const room = 6000 - sizeOf(short.files.get(page)) + 1
  const full = await withWords('a'.repeat(room))
  expect([full.answer.exitCode, sizeOf(full.files.get(page))]).toEqual([0, 6000])

  // The second counts by its letters below the limit, and by its bytes above it.
  for (const words of ['a'.repeat(room + 1), `${'ä'.repeat(1000)}${'a'.repeat(room - 1999)}`]) {
    const over = await withWords(words)
    expect(over.answer.exitCode).toBe(1)
    expect(over.answer.text).toContain('6001 bytes')
    expect(over.answer.text).toContain(`entry 3 with ${String(room + 12)} bytes, entry 2 with 2011 bytes. `)
    expect([over.files.has(page), JSON.parse(over.files.get(`${shop}/work.json`) ?? '')]).toMatchObject([
      false,
      { sessions: [{ end: null }] },
    ])
    await over.note('by-hand', 'Shorter.', { replaces: 3 })
    expect((await over.end()).exitCode).toBe(0)
    expect(over.files.get(page)).toEndWith('- Entry 4: Shorter.\n')
  }
})

test('a session that noted nothing says so on the page, and the last session of a work leaves none', async () => {
  const none = project()
  expect((await none.end()).exitCode).toBe(0)
  expect(none.files.get(page)).toBe('# What shop-1 leaves for the next session\n\nNothing was noted in this session.\n')
  const last = project({ isLast: true })
  await last.note('by-hand', 'b'.repeat(7000))
  expect([(await last.end()).exitCode, last.files.has(page)]).toEqual([0, false])
})
