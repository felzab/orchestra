// The one page of a session over its rounds: what is kept of it, its link, and when a question counts as put to the person.
import type { EngineInterface } from 'claude-code'
import { expect, test } from 'claude-code/testing'
import type { JsonObject } from '../mod/core/types.ts'
import { toHex } from '../mod/core/time.ts'
import { dueLine } from '../mod/events/due.ts'
import { makeScope } from '../mod/events/session.ts'
import { findUnreadable } from '../mod/io/health.ts'
import { findLiveSession } from '../mod/io/holder.ts'
import { closeByRuling, readForPerson } from '../mod/io/questions.ts'
import { answerCall } from '../mod/ops/do.ts'
import { makeRegistry } from '../mod/ops/registry.ts'
import { show } from '../mod/ops/show.ts'
import { dueTexts } from '../mod/text/due.ts'
import { secretStrings } from '../mod/text/secrets.ts'
import { showTexts } from '../mod/text/show.ts'
import { callOf, data, makeCaller, me, recorded, run, worked } from './caller.ts'

const png = '\x89PNG\r\n\x1a\n'
const at = '2026-01-01T03:04:05+00:00'
const asked = `${data}/shop/asked`
const pages = '/home/ada/.cache/orchestra/shop/shop-1/pages'
const ledger = `${data}/shop/ledger/0001.jsonl`

/** The page of an earlier session of the work. */
const earlier = {
  format: 1,
  page: 'aaaa',
  session: 'shop-0',
  link: 'https://claude.ai/old',
  rounds: [{ round: 1, at, state: 'waiting', items: [{ number: 1, entry: 'L-4' }] }],
}

const questions = ['L-1', 'L-2', 'L-3', 'L-4']
  .map((id) => ({ event: 'open', id, at, kind: 'question', text: `Is ${id} right?`, holder: 'person' }))
  .map((line) => `${JSON.stringify(line)}\n`)
  .join('')

interface AskedFile {
  readonly page: string
  readonly link: string | null
  readonly rounds: readonly {
    readonly round: number
    readonly state: string
    readonly items: readonly (JsonObject & { readonly number: number })[]
  }[]
}

/** A session with four open questions to the person, whose pages are published. `files` stand over those given here. */
function shop(files: Readonly<Record<string, string>> = {}) {
  const engine = makeCaller({
    files: {
      ...worked(me).files,
      '/plugin/pages/decide.html': '<script type="application/json" id="data"></script>',
      '/shop/a.png': `${png}a`,
      '/shop/copy.png': `${png}a`,
      '/shop/b.png': `${png}b`,
      [`${data}/my-settings.json`]: JSON.stringify({ publishPages: 'always' }),
      [`${asked}/aaaa.json`]: JSON.stringify(earlier),
      [ledger]: questions,
      ...files,
    },
  })
  const read = async (path: string, options?: { readonly offset: number; readonly length: number }) => {
    const text = await engine.$.fs.read(path)
    return options === undefined ? text : { base64: btoa(text.slice(options.offset, options.offset + options.length)) }
  }
  const $ = { ...engine.$, plugin: { root: '/plugin' }, fs: { ...engine.$.fs, read } } as unknown as EngineInterface
  const ask = (input: JsonObject) =>
    answerCall($, { operations: [show($)], holds: [] }, callOf('show', 'coordinator', input), run)
  /** The file of each page but the earlier session's. */
  const kept = () =>
    [...engine.files]
      .filter(([path]) => path.startsWith(`${asked}/`) && !path.endsWith('/aaaa.json'))
      .map(([, text]) => JSON.parse(text) as AskedFile)
  const readQuestions = async () => (await readForPerson($, await makeScope($, run))).items
  const open = async () => (await readQuestions()).map(({ id }) => id)
  /** The open questions that count as put to the person. */
  const put = async () =>
    (await readQuestions()).flatMap(({ id, askedAt }) => (askedAt === undefined ? [] : [id]))
  const built = () => [...engine.files.keys()].filter((path) => path.startsWith(`${pages}/`)).sort()
  return { ...engine, $, ask, kept, open, put, built }
}

/** A page with an item for each of these entries. */
const pageOf = (...entries: readonly string[]): JsonObject => ({
  title: 'The header',
  items: entries.map((entry) => ({
    kind: 'approve',
    question: `Is ${entry} right?`,
    entry,
    exhibits: [{ file: '/shop/a.png', text: 'The header.' }],
  })),
})

const statesOf = ({ rounds }: AskedFile) => rounds.map(({ round, state }) => [round, state])

test('two options of one item are refused as alike only where all their pictures are the same', async () => {
  const shown = (...files: readonly string[]) => files.map((file) => ({ file: `/shop/${file}.png`, text: 'The header.' }))
  const draft = (text: string) => ({ text })
  for (const [name, one, other, isAlike] of [
    ['two files of equal content beside one wording', [...shown('a'), draft('Hi')], [draft('Hi'), ...shown('copy')], true],
    ['one picture beside two wordings', [...shown('a'), draft('Hi')], [...shown('a'), draft('Ho')], false],
    ['two files that differ in one byte', shown('a'), shown('b'), false],
    ['the same on the desktop and another on the phone', shown('a', 'a'), shown('copy', 'b'), false],
    ['the same in another order', shown('a', 'b'), shown('b', 'a'), false],
  ] as const) {
    const folder = shop()
    const options: JsonObject[] = [
      { name: 'Plain', line: 'No picture.' },
      { name: 'Round', line: 'It is round.', exhibits: one },
      { name: 'Square', line: 'It is square.', exhibits: other },
    ]
    const { exitCode, text } = await folder.ask({ title: 'The header', items: [{ kind: 'choose', question: 'Which?', options }] })
    expect([name, exitCode, folder.built().length]).toEqual([name, isAlike ? 1 : 0, isAlike ? 0 : 1])
    if (isAlike) expect(text).toContain('"items[0].options[1]" (Round) and "items[0].options[2]" (Square) show the same')
  }
})

test('a session has one page, whose rounds follow each other under one link, and each question knows if it is put', async () => {
  const first = shop()
  expect((await first.ask(pageOf('L-1', 'L-2', 'L-3'))).exitCode).toBe(0)
  const [{ page, ...rest } = { page: '', rounds: [] }] = first.kept()
  expect(page).toMatch(/^[a-z0-9]{4}$/)
  const bytes = Uint8Array.from(`${png}a`, (sign) => sign.charCodeAt(0))
  const sha256 = toHex(new Uint8Array(await crypto.subtle.digest('SHA-256', bytes)))
  const picture = { file: '/shop/a.png', text: 'The header.', sha256 }
  expect(rest).toEqual({
    format: 1,
    session: 'shop-1',
    link: null,
    rounds: [
      {
        round: 1,
        at: expect.any(String) as unknown,
        state: 'waiting',
        items: ['L-1', 'L-2', 'L-3'].map((entry, index) => ({
          kind: 'approve',
          question: `Is ${entry} right?`,
          entry,
          exhibits: [picture],
          number: index + 1,
        })),
      },
    ],
  })
  expect(await first.put()).toEqual(['L-1', 'L-2', 'L-3'])

  // The link, while the round waits. That of a page of another session is not taken, nor that of none.
  const before = new Map(first.files)
  for (const other of ['aaaa', 'zzzz']) {
    const { exitCode, text } = await first.ask({ page: other, link: 'https://claude.ai/x' })
    expect([exitCode, text.includes(`"${other}" is not the page of this session`)]).toEqual([1, true])
  }
  expect(first.files).toEqual(before)
  for (const link of ['https://claude.ai/one', 'https://claude.ai/two']) {
    expect((await first.ask({ page, link })).exitCode).toBe(0)
    expect(first.kept().map((one) => [one.link, statesOf(one)])).toEqual([[link, [[1, 'waiting']]]])
  }
  expect(first.built()).toEqual([`${pages}/${page}-1.html`])

  // A call that is refused puts no question.
  expect((await first.ask(pageOf('L-4', 'L-9'))).exitCode).toBe(1)
  expect(await first.put()).toEqual(['L-1', 'L-2', 'L-3'])

  // A new process, as after a reload. L-3 was answered in the chat meanwhile.
  const second = shop(Object.fromEntries(first.files))
  await closeByRuling(second.$, await makeScope(second.$, run), [{ id: 'L-3', ruling: 1 }])
  const { exitCode, text } = await second.ask(pageOf('L-4', 'L-1'))
  expect([exitCode, text.includes('https://claude.ai/two')]).toEqual([0, true])
  const [now] = second.kept()
  expect(second.kept()).toHaveLength(1)
  expect(now && [now.page, now.link, statesOf(now)]).toEqual([page, 'https://claude.ai/two', [[1, 'replaced'], [2, 'waiting']]])
  expect(now?.rounds[1]?.items.map(({ number, entry }) => [number, entry])).toEqual([[1, 'L-4'], [2, 'L-1']])
  expect(second.built()).toEqual([`${pages}/${page}-1.html`, `${pages}/${page}-2.html`])
  expect(await second.put()).toEqual(['L-1', 'L-4'])
  expect(await second.open()).toEqual(['L-1', 'L-2', 'L-4'])

  // A round that was answered stays so, and what it left open stays put.
  const path = `${asked}/${page}.json`
  second.files.set(path, (second.files.get(path) ?? '').replace('"waiting"', '"answered"'))
  await second.ask(pageOf('L-2'))
  expect(second.kept().map(statesOf)).toEqual([[[1, 'replaced'], [2, 'answered'], [3, 'waiting']]])
  expect(await second.put()).toEqual(['L-1', 'L-2', 'L-4'])

  // The next session has a page of its own.
  const [session] = recorded.sessions
  const sessions = [{ ...session, end: at }, { ...session, number: 2, name: 'shop-2' }]
  second.files.set(`${data}/shop/work.json`, JSON.stringify({ ...recorded, sessions }))
  await second.ask(pageOf('L-2'))
  const next = second.kept().find((one) => one.page !== page)
  expect(next && [next.link, statesOf(next)]).toEqual([null, [[1, 'waiting']]])
  expect(second.files.get(`${asked}/aaaa.json`)).toBe(JSON.stringify(earlier))
})

test('while the person is away no page takes the place of theirs, and the same call once they are back puts each question', async () => {
  const page = pageOf('L-1', 'L-2')
  /** A page is given out, the person leaves, a further page is asked for, and they come back. */
  const leaveAndReturn = async () => {
    const folder = shop()
    const path = `${data}/shop/work.json`
    await folder.ask(pageOf('L-1', 'L-4'))
    const here = folder.files.get(path) ?? ''
    folder.files.set(path, JSON.stringify({ ...(JSON.parse(here) as object), away: { since: at, words: null } }))
    const before = new Map(folder.files)
    const { exitCode, text } = await folder.ask(page)
    const isUnwritten = [...folder.files].every(([file, held]) => before.get(file) === held)
    folder.files.set(path, here)
    return { ...folder, told: [exitCode, text, isUnwritten] }
  }
  const answered = await leaveAndReturn()
  const block = `orchestra answers ${answered.kept()[0]?.page ?? ''} round 1\n1 fits\n2 fits`
  await answerCall(answered.$, makeRegistry(answered.$), callOf('answers', 'coordinator', { block }), run)
  expect(await answered.open()).toEqual(['L-2', 'L-3'])
  expect(answered.told).toEqual([1, showTexts.away, true])

  // A conversation that lost the answer of `show` meanwhile hears of the two that were never put.
  const folder = await leaveAndReturn()
  const $ = { ...folder.$, agent: { list: () => Promise.resolve([]) } } as unknown as EngineInterface
  const scope = await makeScope($, run)
  const live = await findLiveSession($, scope)
  expect(live && (await dueLine($, scope, live))).toContain(dueTexts.unasked(2))
  expect((await folder.ask(page)).exitCode).toBe(0)
  expect(await folder.put()).toEqual(['L-1', 'L-2'])
})

test('after a call that was cut off between its writes, the same call again puts right which questions were put', async () => {
  for (const [cut, after, rounds] of [
    ['page', [[1, 'waiting']], 2],
    ['asked', [[1, 'waiting']], 2],
    ['ledger', [[1, 'replaced'], [2, 'waiting']], 3],
  ] as const) {
    const folder = shop()
    await folder.ask(pageOf('L-1', 'L-3'))
    const [{ page } = { page: '' }] = folder.kept()
    const path = { page: `${pages}/${page}-2.html`, asked: `${asked}/${page}.json`, ledger }[cut]
    folder.holdFile(path, 'EPERM', Infinity)
    const { exitCode, text } = await folder.ask(pageOf('L-1', 'L-2'))
    expect([cut, exitCode, text.includes(path)]).toEqual([cut, 1, true])
    expect([cut, folder.kept().map(statesOf), await folder.put()]).toEqual([cut, [after], ['L-1', 'L-3']])
    expect([cut, folder.built().length]).toEqual([cut, cut === 'page' ? 1 : 2])

    folder.holdFile(path, 'EPERM', 0)
    expect((await folder.ask(pageOf('L-1', 'L-2'))).exitCode).toBe(0)
    expect([cut, folder.kept()[0]?.rounds.length, await folder.put()]).toEqual([cut, rounds, ['L-1', 'L-2']])
  }
})

test("what a page asked is named where it cannot be read, and no page is built that may be the session's second", async () => {
  const path = `${asked}/bbbb.json`
  const folder = shop({ [path]: '{"format": 1' })
  const unreadable = await findUnreadable(folder.$, await makeScope(folder.$, run))
  expect(unreadable.map((file) => file.path)).toEqual([path])
  const { exitCode, text } = await folder.ask(pageOf('L-1'))
  expect([exitCode, text.includes(path), folder.built()]).toEqual([1, true, []])
})

test('a secret in what a page is given stands neither on it nor in the record, and the answer says so', async () => {
  // Made up and put together as the test runs, so that no scanner takes this file for a leak.
  const key = ['ghp', 'Zq7Rw2Lx9Tb4'.repeat(3)].join('_')
  const folder = shop()
  const items = [{ kind: 'approve', question: 'Does the mail fit?', exhibits: [{ text: `Your key is ${key}.` }] }]
  const { exitCode, text } = await folder.ask({ title: `The mail with ${key}`, items })
  expect([exitCode, text.includes(secretStrings.notKept)]).toEqual([0, true])
  expect([...folder.files.values()].join('\n')).not.toContain(key)
  expect(folder.kept()[0]?.rounds[0]?.items).toMatchObject([{ exhibits: [{ text: `Your key is ${secretStrings.removed}.` }] }])
})
