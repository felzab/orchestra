// The person's own words as the program writes them down: whoever checks a work reads them and nothing Claude says of them.
import type { PromptSubmitInput, ToolCallInput, ToolCallResult } from 'claude-code'
import { expect, test } from 'claude-code/testing'
import type { Said } from '../types/index.d.ts'
import { noteWords, takeDialog } from '../mod/events/answers.ts'
import { end } from '../mod/ops/end.ts'
import { open } from '../mod/ops/open.ts'
import { findOpenQuestions } from '../mod/io/said.ts'
import { answerTexts } from '../mod/text/answers.ts'
import { secretStrings } from '../mod/text/secrets.ts'
import { data, faultsIn, inProject, makeCaller, shownIn } from './caller.ts'
import { standIn } from './engine.ts'

/** Made up and put together as the test runs, so that no scanner takes this file for a leak. */
const key = ['ghp', 'Zq7Rw2Lx9Tb4'.repeat(3)].join('_')

function sit(given: Parameters<typeof makeCaller>[0] = {}) {
  const engine = inProject(makeCaller(given))
  const replies: { role: 'user' | 'assistant'; text: string }[] = []
  const $ = standIn(engine.$, { session: { messages: () => Promise.resolve(replies) } })
  const says = (text: string, change: Partial<PromptSubmitInput> = {}) =>
    noteWords($, { text, wait: false, origin: { kind: 'composer' }, ...change })
  const linesOf = (work = 'shop') =>
    (engine.files.get(`${data}/works/${work}/answers.jsonl`) ?? '')
      .split('\n')
      .flatMap((line) => (line === '' ? [] : [JSON.parse(line) as Said]))
  return { ...engine, $, replies, says, linesOf, wordsIn: (work?: string) => linesOf(work).map(({ words }) => words) }
}

const ask = {
  tool: 'AskUserQuestion',
  tool_use_id: 'u1',
  questions: [
    { question: 'Which colour?', header: 'Colour', multiSelect: false, options: [{ label: 'Red', description: 'As the door' }, { label: 'Blue' }] },
    { question: 'Which days?', header: 'Days', multiSelect: true, options: [{ label: 'Monday' }, { label: 'Friday' }] },
  ],
} as unknown as ToolCallInput
const answered = (result: unknown): ToolCallResult => ({ result })

test('what is typed from a start on stands in the work that is opened then, and a chat without a start keeps nothing', async () => {
  const { $, says, wordsIn, state, linesOf, replies } = sit()
  await says('How do I sort a list?')
  expect(state.has('saidBefore')).toBe(false)
  await says('/orchestra:start Build a till')
  replies.push({ role: 'assistant', text: 'Shall I build this?' }, { role: 'user', text: '' })
  await says('Yes, the second')
  await open($, { work: 'shop' })
  await says('And in red')
  expect(wordsIn()).toEqual(['Build a till', 'Yes, the second', 'And in red'])
  expect(linesOf().map(({ by, question }) => [by, question])).toEqual([
    ['prompt', null],
    ['prompt', 'Shall I build this?'],
    ['prompt', 'Shall I build this?'],
  ])
})

test('what they say after the end waits for the next open, also in a process that was started since', async () => {
  for (const isAnew of [false, true]) {
    const { $, says, wordsIn, state } = sit()
    await says('/orchestra:start Build a till')
    await open($, { work: 'shop' })
    await end($, { endsWork: 'It ends here' })
    if (isAnew) state.delete('saidBefore')
    await says('Now add a receipt')
    expect(wordsIn()).toEqual(['Build a till'])
    await open($, { work: 'shop' })
    expect(wordsIn()).toEqual(['Build a till', 'Now add a receipt'])
  }
})

test('a start that is typed beside an open work waits for the work that is opened for it', async () => {
  const { $, says, wordsIn } = sit({ work: {} })
  await says('/orchestra:start')
  await says('The till first')
  await says('/orchestra:start Draw a sign')
  await says('With a lamp')
  await open($, { work: 'sign' })
  expect([wordsIn(), wordsIn('sign')]).toEqual([['The till first'], ['Draw a sign', 'With a lamp']])
})

test('no prompt but the words of the person counts, on the phone and of a script too', async () => {
  const { says, wordsIn } = sit({ work: {} })
  for (const kind of ['task-notification', 'peer', 'auto-continuation', 'coordinator'] as const) await says(kind, { origin: { kind } as never })
  await says('a reminder', { isMeta: true })
  await says('from the phone', { origin: { kind: 'bridge' } })
  await says('from a script', { origin: { kind: 'sdk' } })
  expect(wordsIn()).toEqual(['from the phone', 'from a script'])
})

test('of a long paste the middle is left out and named, and what they typed around it stays', async () => {
  const { says, wordsIn } = sit({ work: {} })
  await says(`Before. ${'x'.repeat(40_000)} And behind.`)
  const words = wordsIn()[0] ?? ''
  expect([words.startsWith('Before. x'), words.endsWith('x And behind.')]).toEqual([true, true])
  expect(words).toContain(answerTexts.cut(10_020))
  expect(words.length < 30_100).toBe(true)
  await says('y'.repeat(30_000))
  expect(wordsIn()[1]).toBe('y'.repeat(30_000))
})

test('of a long reply its last lines stand beside the answer', async () => {
  const { says, linesOf, replies } = sit({ work: {} })
  replies.push({ role: 'assistant', text: `${'A long line of the plan.\n'.repeat(100)}Shall I build this?` })
  await says('Yes')
  const [{ question } = { question: null }] = linesOf()
  expect([question?.startsWith('A long line'), question?.endsWith('Shall I build this?'), (question?.length ?? 0) <= 1000]).toEqual([true, true, true])
})

test('a key in a prompt or a dialog reaches no file, and the person is told', async () => {
  const engine = sit({ work: {} })
  await engine.says(`Use ${key} for it`)
  await takeDialog(engine.$, ask, () => Promise.resolve(answered({ answers: { 'Which colour?': key } })), 'engine')
  expect(engine.wordsIn()).toEqual([`Use ${secretStrings.removed} for it`, secretStrings.removed, ''])
  expect([...engine.files.values()].some((text) => text.includes(key))).toBe(false)
  expect(shownIn(engine)).toEqual([secretStrings.notKept, secretStrings.notKept])
})

test('each question of a dialog stands with what came of it', async () => {
  const [colour, days] = ['Which colour?', 'Which days?']
  const offered = [['Red: As the door', 'Blue'], ['Monday', 'Friday']]
  const cases: readonly (readonly [string, ToolCallResult, readonly (string | null)[], number])[] = [
    ['answered', answered({ answers: { [colour]: 'Red', [days]: ['Monday', 'Friday'] } }), ['Red', 'Monday, Friday'], 0],
    ['with a note', answered({ answers: { [colour]: 'Red' }, annotations: { [colour]: { notes: 'but dark' } } }), ['Red\nbut dark', ''], 0],
    ['passed over', answered({ answers: { [colour]: '[No preference]' }, annotations: { [days]: { unanswered: 'skipped' } } }), ['', ''], 0],
    ['one reply to all', answered({ answers: {}, response: 'You choose' }), ['You choose', 'You choose'], 0],
    ['closed', { isError: true, result: "The user doesn't want to answer" }, ['', ''], 0],
    ['closed by itself', answered({ answers: { [colour]: 'Red' }, afkTimeoutMs: 1000 }), [null, null], 2],
    ["in don't-ask mode", { isError: true, result: 'Error: Permission to use AskUserQuestion has been denied' }, [null, null], 2],
    ['of a wrong form', { isError: true, result: 'InputValidationError: too many' }, [], 0],
    ['refused by a hook', { deny: 'no' }, [], 0],
  ]
  for (const [what, result, words, count] of cases) {
    const { $, wordsIn, linesOf } = sit({ work: {} })
    expect([what, await takeDialog($, ask, () => Promise.resolve(result), 'engine')]).toEqual([what, result])
    // What the person closes is written down behind the handler, which Claude Code may cut short there.
    await $.clock.sleep(0)
    for (let turn = 0; turn < 200; turn += 1) await Promise.resolve()
    expect([what, wordsIn()]).toEqual([what, words])
    const open = await findOpenQuestions($, 'shop')
    expect([what, open.map(({ options }) => options)]).toEqual([what, offered.slice(0, count)])
    expect(linesOf().map(({ question }) => question)).toEqual([colour, days].slice(0, words.length))
  }
})

test('a question that nobody saw is open until it is answered in the same words', async () => {
  const { $ } = sit({ work: {} })
  await takeDialog($, ask, () => Promise.resolve(answered({ afkTimeoutMs: 1000 })), 'engine')
  await takeDialog($, ask, () => Promise.resolve(answered({ answers: { 'Which days?': 'Monday' }, afkTimeoutMs: undefined })), 'engine')
  expect(await findOpenQuestions($, 'shop')).toEqual([])
})

test("a dialog of orchestra's own and one in a plain chat are written down nowhere, and an answer that cannot be kept still arrives", async () => {
  const result = answered({ answers: { 'Which colour?': 'Red' } })
  const own = sit({ work: {} })
  await takeDialog(own.$, ask, () => Promise.resolve(result), 'orchestra@inline')
  const chat = sit()
  await takeDialog(chat.$, ask, () => Promise.resolve(result), 'engine')
  expect([own.wordsIn(), chat.steps, chat.state.has('saidBefore')]).toEqual([[], [], false])

  const broken = sit({ work: {} })
  const write = () => Promise.reject(new Error('planted'))
  const $ = standIn(broken.$, { fs: { write } })
  expect(await takeDialog($, ask, () => Promise.resolve(result), 'engine')).toEqual(result)
  expect([shownIn(broken).length, faultsIn(broken)]).toEqual([1, []])
})
