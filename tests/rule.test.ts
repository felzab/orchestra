// What the person decides in the chat, driven through the dispatch as the coordinator calls it.
import type { EngineInterface } from 'claude-code'
import { expect, test } from 'claude-code/testing'
import type { Ruling } from '../mod/core/records.ts'
import type { Answer, Caller, JsonObject } from '../mod/core/types.ts'
import { makeScope } from '../mod/events/session.ts'
import { mayRun } from '../mod/io/command-approval.ts'
import { answerCall } from '../mod/ops/do.ts'
import { makeRegistry } from '../mod/ops/registry.ts'
import { configFileTexts } from '../mod/text/config-file.ts'
import { ruleTexts } from '../mod/text/rule.ts'
import { secretStrings } from '../mod/text/secrets.ts'
import { callOf, data, makeCaller, me, recorded, run, shownIn, worked } from './caller.ts'
import type { Given } from './engine.ts'

const path = `${data}/shop/rulings.jsonl`
const mine = `${data}/my-settings.json`
const inDialog: Ruling = {
  number: 1,
  at: '2026-01-02T03:04:05+00:00',
  session: 'shop-1',
  question: 'Which colour?',
  options: ['Blue (Recommended)', 'Red'],
  recommended: 'Blue (Recommended)',
  answer: 'Red',
  reach: 'question',
  source: 'dialog',
  withdraws: null,
  sets: null,
  note: 'As on the sign.',
  replaces: null,
}

/** The folder of a work this conversation holds, with these rulings and files besides. */
function deskOf(rulings: readonly Ruling[], files: Given['files'] = {}, answers: readonly string[] = []) {
  const lines = rulings.map((one) => `${JSON.stringify(one)}\n`).join('')
  const engine = makeCaller({ files: { ...worked(me).files, ...(lines === '' ? {} : { [path]: lines }), ...files }, answers })
  /** What another program holds, each file and all in each folder, so that nothing there is written or removed. */
  const stuck = new Set<string>()
  const free = (file: string): Promise<void> =>
    [...stuck].some((one) => file.startsWith(one)) ? Promise.reject(new Error('EBUSY: failed: EBUSY')) : Promise.resolve()
  const remove = (file: string) => free(file).then(() => engine.$.fs.remove(file))
  const write = (file: string, text: string) => free(file).then(() => engine.$.fs.write(file, text))
  const $ = { ...engine.$, fs: { ...engine.$.fs, remove, write } } as EngineInterface
  const call = (operation: string, input: JsonObject = {}, caller: Caller | 'script' = 'coordinator'): Promise<Answer> => {
    const incoming = caller === 'script' ? { ...callOf(operation, 'person', input), origin: 'sdk' } : callOf(operation, caller, input)
    return answerCall($, makeRegistry($), incoming, run)
  }
  const lineFor = async (name: string) =>
    (await call('config')).text.split('\n').find((line) => line.startsWith(`${name}:`))
  return {
    ...engine,
    $,
    stuck,
    call,
    rule: (input: JsonObject, caller?: Caller | 'script') => call('rule', input, caller),
    lineFor,
    stored: () =>
      (engine.files.get(path) ?? '')
        .split('\n')
        .slice(0, -1)
        .map((line) => JSON.parse(line) as Ruling),
    /** The session ends, and the next one of the work begins where `isBegun` says so. */
    goOn: (isBegun = true) => {
      const [first] = recorded.sessions
      const next = isBegun ? [{ ...first, number: 2, name: 'shop-2' }] : []
      const sessions = [{ ...first, end: '2026-01-02T04:04:05+00:00' }, ...next]
      engine.files.set(`${data}/shop/work.json`, JSON.stringify({ ...recorded, sessions }))
    },
  }
}

test("the person's words stand with their reach, and a ruling gets another one by its number alone", async () => {
  const desk = deskOf([inDialog])
  const widened = { ...inDialog, number: 2, reach: 'work', replaces: 1 }
  const chat = { question: null, options: [], recommended: null, source: 'chat', note: null, replaces: null }
  const cases = [
    { input: { number: 1, reach: 'work' }, line: widened },
    // By the same number once more: the line that counted until now is the one that ends.
    { input: { number: 1, reach: 'session' }, line: { ...widened, number: 3, reach: 'session', replaces: 2 } },
    { input: { words: 'Just build it.', reach: 'work' }, line: { ...chat, answer: 'Just build it.', reach: 'work' } },
    { input: { words: 'Skip this.', reach: 'session' }, line: { ...chat, answer: 'Skip this.', reach: 'session' } },
    {
      input: { words: 'The second.', reach: 'question', question: 'Which "door"?' },
      line: { ...chat, answer: 'The second.', reach: 'question', question: 'Which "door"?' },
    },
  ] as const
  for (const [index, { input, line }] of cases.entries()) {
    expect(await desk.rule(input)).toEqual({ text: ruleTexts.taken(index + 2, input.reach), exitCode: 0 })
    const last = desk.stored().at(-1)
    const own = { number: index + 2, at: last?.at ?? '', session: 'shop-1', withdraws: null, sets: null }
    expect(last).toEqual({ ...line, ...own })
  }
  expect(desk.stored()[0]).toEqual(inDialog)

  // Made up and put together as the test runs, so that no scanner takes this file for a leak.
  const key = ['ghp', 'Zq7Rw2Lx9Tb4'.repeat(3)].join('_')
  expect((await desk.rule({ words: `Use ${key}.`, reach: 'work' })).text).toContain(secretStrings.notKept)
})

test('a call that is no ruling is refused, and nothing is written', async () => {
  const days = { keepWorkingFilesDays: 30 }
  const words = 'Keep files for 30 days.'
  const valued: Ruling = { ...inDialog, number: 2, reach: 'session', sets: { reviewFixRounds: 3 } }
  const byScript = { says: configFileTexts.notByScript, exitCode: 1, caller: 'script' } as const
  const cases: readonly { input: JsonObject; says: string; exitCode: number; caller?: Caller | 'script' }[] = [
    { input: { number: 1, reach: 'person' }, says: 'question, session or work', exitCode: 2 },
    { input: { number: 1, reach: 'work', words }, says: ruleTexts.toWiden, exitCode: 2 },
    { input: { number: 1 }, says: ruleTexts.toWiden, exitCode: 2 },
    { input: { words }, says: ruleTexts.toRecord, exitCode: 2 },
    { input: { withdraw: 1 }, says: ruleTexts.toWithdraw, exitCode: 2 },
    { input: { withdraw: 1, words, reach: 'work' }, says: ruleTexts.toWithdraw, exitCode: 2 },
    { input: { withdraw: 1, words, question: 'Which?' }, says: ruleTexts.toWithdraw, exitCode: 2 },
    { input: { number: 1, reach: 'work', question: 'Which?' }, says: ruleTexts.toWiden, exitCode: 2 },
    // A value the program reads, meant from now on or for no session and no work.
    { input: { words, sets: days }, says: '"keepWorkingFilesDays" is changed with "set" of config', exitCode: 2 },
    { input: { words, sets: days, reach: 'question' }, says: '"keepWorkingFilesDays" is changed', exitCode: 2 },
    { input: { number: 2, reach: 'question' }, says: '"reviewFixRounds" is changed', exitCode: 1 },
    { input: { words, sets: { keepWorkingFilesDays: -1 }, reach: 'work' }, says: 'sets.keepWorkingFilesDays', exitCode: 2 },
    { input: { words, sets: { colour: 'red' }, reach: 'work' }, says: 'there is no field "sets.colour"', exitCode: 2 },
    { input: { number: 7, reach: 'work' }, says: ruleTexts.notStanding(7), exitCode: 1 },
    { input: { withdraw: 'make', words }, says: ruleTexts.noYes('make'), exitCode: 1 },
    { input: { words, reach: 'work' }, says: '', exitCode: 1, caller: 'agent' },
    // A model can start a script, so none gives a value of the person's, passes one on or takes one back.
    { input: { words, reach: 'session', sets: { gate: 'make', publishPages: 'always' } }, ...byScript },
    { input: { number: 2, reach: 'work' }, ...byScript },
    { input: { withdraw: 2, words }, ...byScript },
  ]
  for (const { input, says, exitCode, caller } of cases) {
    const desk = deskOf([inDialog, valued])
    const before = desk.files.get(path)
    const answer = await desk.rule(input, caller)
    expect([input, answer.exitCode]).toEqual([input, exitCode])
    expect(answer.text).toContain(says)
    expect(desk.files.get(path)).toBe(before)
  }
  // A ruling that gives no value stays open to one.
  expect((await deskOf([]).rule({ words, reach: 'work' }, 'script')).exitCode).toBe(0)
})

test('a value for this session or this work is in force for as long, and no file of settings changes', async () => {
  const settings = '{"reviewFixRounds": 4}'
  const old = 'reviewFixRounds: 4 (person)'
  const words = 'Three rounds of fixes.'
  const given = { words, reach: 'session', sets: { reviewFixRounds: 3 } }
  const five = { ...given, reach: 'work', sets: { reviewFixRounds: 5 } }
  const cases: readonly { calls: readonly JsonObject[]; now: string; next: string; says?: string }[] = [
    { calls: [given], now: 'reviewFixRounds: 3 (session)', next: old },
    // The later word does not count yet.
    {
      calls: [given, five],
      now: 'reviewFixRounds: 3 (session)',
      next: 'reviewFixRounds: 5 (work)',
      says: ruleTexts.outranked('reviewFixRounds'),
    },
    { calls: [{ ...given, reach: 'work' }], now: 'reviewFixRounds: 3 (work)', next: 'reviewFixRounds: 3 (work)' },
    { calls: [{ ...given, reach: 'work' }, { number: 1, reach: 'session' }], now: 'reviewFixRounds: 3 (session)', next: old },
    // The number given is that of the first line, which another has replaced.
    { calls: [given, { number: 1, reach: 'work' }, { words: 'No, as before.', withdraw: 1 }], now: old, next: old },
  ]
  for (const { calls, now, next, says } of cases) {
    const desk = deskOf([], { [mine]: settings })
    let last = ''
    for (const input of calls) last = (await desk.rule(input)).text
    expect(await desk.lineFor('reviewFixRounds')).toBe(now)
    expect(last).toContain(`is now ${now.slice('reviewFixRounds: '.length)}`)
    expect(last.includes(ruleTexts.outranked('reviewFixRounds'))).toBe(says !== undefined)
    // The person sees each change, since the model need not tell of it, and that it does not last.
    const shown = shownIn(desk)
    expect(shown.length).toBe(says === undefined ? calls.length : 1)
    for (const [index, text] of shown.entries()) {
      const { reach } = calls[index] as { reach?: Ruling['reach'] }
      expect(text).toStartWith(reach === undefined ? ruleTexts.takenBack('') : ruleTexts.noted(reach, ''))
    }
    desk.goOn()
    expect(await desk.lineFor('reviewFixRounds')).toBe(next)
    expect(desk.files.get(mine)).toBe(settings)
  }
})

test('a page that the person answered in the chat waits no more once the ruling names it, and a page nobody has answered still does', async () => {
  const at = '2026-01-02T03:00:00+00:00'
  const file = `${data}/shop/asked/428d.json`
  const items = [{ number: 1, question: 'Which look?' }, { number: 2, question: 'Is this true?' }, { number: 3, question: 'Which size?', entry: 'L-1' }]
  const rounds = [{ round: 1, at, state: 'replaced', items: [] }, { round: 2, at, state: 'waiting', items }]
  const entry = { event: 'open', id: 'L-1', at, kind: 'question', text: 'Which size?', holder: 'person' }
  const deskWithPage = () =>
    deskOf([], {
      [file]: JSON.stringify({ format: 1, page: '428d', session: 'shop-1', link: 'https://claude.ai/page', rounds }),
      [`${data}/shop/ledger/0001.jsonl`]: `${JSON.stringify(entry)}\n`,
    })
  const statesIn = (desk: ReturnType<typeof deskOf>): readonly string[] =>
    (JSON.parse(desk.files.get(file) ?? '') as { rounds: { state: string }[] }).rounds.map(({ state }) => state)
  const waits = async (desk: ReturnType<typeof deskOf>): Promise<string | undefined> =>
    /^\d questions? waits? for you(?: on this page)?/m.exec((await desk.call('status', {}, 'person')).text)?.[0]
  const isOpen = ruleTexts.stillOpen(1, [{ id: 'L-1', text: entry.text }])
  const words = { words: 'the bright one, and yes, all true', question: 'Page 428d, round 2: 1 and 2', reach: 'work' }

  const desk = deskWithPage()
  expect(await waits(desk)).toBe('3 questions wait for you on this page')
  // Which questions words answer that hold several of them nobody can say but Claude, so it is told how it says so.
  expect(await desk.rule(words)).toEqual({ exitCode: 0, text: [ruleTexts.taken(1, 'work'), isOpen, ruleTexts.stillOnPage(1, '428d', 2)].join('\n\n') })
  expect([await waits(desk), statesIn(desk)]).toEqual(['3 questions wait for you on this page', ['replaced', 'waiting']])
  expect(await desk.rule({ number: 1, page: '428d' })).toEqual({ exitCode: 0, text: ruleTexts.pageAnswered('428d') })
  // What stands in the ledger is still closed by itself.
  expect([await waits(desk), statesIn(desk), desk.stored().length]).toEqual(['1 question waits for you', ['replaced', 'answered'], 1])

  const named = deskWithPage()
  // The words are on record once, though the page cannot be written, and the call that is named makes the rest good.
  named.stuck.add(file)
  const kept = await named.rule({ ...words, page: '428d' })
  expect([kept.exitCode === 0, kept.text.includes(ruleTexts.pageWaits(1, '428d')), statesIn(named)]).toEqual([false, true, ['replaced', 'waiting']])
  named.stuck.clear()
  expect((await named.rule({ number: 1, reach: 'session', page: '428d' })).text).toBe([ruleTexts.taken(2, 'session'), ruleTexts.pageAnswered('428d')].join('\n\n'))
  expect([statesIn(named), named.stored().length]).toEqual([['replaced', 'answered'], 2])

  const once = deskWithPage()
  expect((await once.rule({ ...words, page: '428d' })).text).toBe([ruleTexts.taken(1, 'work'), ruleTexts.pageAnswered('428d'), isOpen].join('\n\n'))
  for (const page of ['428d', 'ffff']) expect((await once.rule({ ...words, page })).text).toContain(ruleTexts.noPage(page))
  expect(once.stored()).toHaveLength(1)
  for (const [input, says] of [[{ page: '428d' }, ruleTexts.toRecord], [{ words: 'No.', withdraw: 1, page: '428d' }, ruleTexts.toWithdraw]] as const) {
    expect((await once.rule(input)).text).toContain(says)
  }
})

test('the level the person names is a ruling, and the answer says how the session gets it', async () => {
  const quick = { words: 'Quick.', reach: 'work', sets: { thoroughness: 'quick' } }
  const back = { words: 'No, check it as usual.', withdraw: 1 }
  const cases = [
    { stored: 'thorough', isOpen: true, first: ruleTexts.levelToo('quick'), then: ruleTexts.levelToo('thorough') },
    { stored: 'auto', isOpen: true, first: ruleTexts.levelToo('quick'), then: ruleTexts.levelToChoose },
    { stored: 'normal', isOpen: false, first: ruleTexts.levelAtOpen('quick'), then: ruleTexts.levelAtOpen('normal') },
  ]
  for (const { stored, isOpen, first, then } of cases) {
    const desk = deskOf([], { [mine]: JSON.stringify({ thoroughness: stored }) })
    if (!isOpen) desk.goOn(false)
    const answer = await desk.rule(quick)
    expect(answer).toMatchObject({ exitCode: 0 })
    expect(answer.text).toEndWith(first)
    expect(desk.stored()).toMatchObject([{ answer: 'Quick.', reach: 'work', sets: quick.sets }])
    expect(await desk.lineFor('thoroughness')).toBe('thoroughness: quick (work)')
    expect((await desk.rule(back)).text).toEndWith(then)
  }
})

test('before a session or a work is open the answer says when the call will be taken', async () => {
  const forSession = { words: 'Three rounds.', reach: 'session', sets: { reviewFixRounds: 3 } }
  const between = deskOf([inDialog])
  between.goOn(false)
  for (const input of [forSession, { number: 1, reach: 'session' }]) {
    const answer = await between.rule(input)
    expect([answer.exitCode, answer.text.includes(ruleTexts.noSession)]).toEqual([1, true])
  }
  expect(between.stored()).toEqual([inDialog])
  // A wish that comes after the work has ended is read nowhere any more.
  const ended = { ...recorded, sessions: recorded.sessions.map((one) => ({ ...one, end: recorded.createdAt })), end: { at: recorded.createdAt, how: 'done' } }
  between.files.set(`${data}/shop/work.json`, JSON.stringify(ended))
  expect((await between.rule({ words: 'Print it too.', reach: 'work' })).exitCode).toBe(1)

  const { $ } = makeCaller()
  const answer = await answerCall($, makeRegistry($), callOf('rule', 'coordinator', forSession), run)
  expect(answer).toEqual({ text: ruleTexts.notOpen, exitCode: 1 })
})

test('a yes to a command that is taken back is gone from this folder, and the command is shown again', async () => {
  const command = 'echo "a"\u202e'
  const config = { '/shop/.claude/orchestra/config.json': JSON.stringify({ gate: command }) }
  const desk = deskOf([], config, ['Run it', 'Do not run it'])
  const may = async () => mayRun(desk.$, await makeScope(desk.$, run), command)
  const yeses = () => [...desk.files.keys()].filter((file) => file.startsWith(`${data}/policies/`))
  expect(await may()).toBe('allowed')
  const [yes = ''] = yeses()
  const elsewhere = `${data}/policies/elsewhere.json`
  desk.files.set(elsewhere, (desk.files.get(yes) ?? '').replace('"/shop"', '"/till"'))
  expect(await may()).toBe('allowed')
  expect(desk.asked).toHaveLength(1)

  const call = { words: 'Never run that again.', withdraw: command }
  desk.stuck.add(yes)
  const shown = 'echo "a"\\u{202e}'
  const kept = await desk.rule(call)
  expect(kept.exitCode).toBe(1)
  expect(kept.text).toStartWith(ruleTexts.yesStands(1, shown))
  desk.stuck.clear()
  expect(await desk.rule(call)).toEqual({ text: ruleTexts.yesWithdrawn(2, shown), exitCode: 0 })
  expect(yeses()).toEqual([elsewhere])
  expect(desk.stored().at(-1)).toMatchObject({ question: shown, answer: call.words, reach: 'question' })
  expect(await may()).toBe('refused')
  expect(desk.asked).toHaveLength(2)

  // It may be that yes, so nobody is told that there is none.
  const damaged = `${data}/policies/damaged.json`
  desk.files.set(damaged, '{')
  const unread = await desk.rule(call)
  expect([unread.exitCode, unread.text.includes(damaged)]).toEqual([1, true])
})

test('a yes that could not be stored is taken back in this conversation', async () => {
  const desk = deskOf([], { '/shop/.claude/orchestra/config.json': '{"gate": "make"}' }, ['Run it', 'Do not run it'])
  const may = async () => mayRun(desk.$, await makeScope(desk.$, run), 'make')
  desk.stuck.add(`${data}/policies/`)
  expect(await may()).toBe('allowed')
  desk.stuck.clear()
  expect(await may()).toBe('allowed')
  expect(desk.asked).toHaveLength(1)
  const call = { words: 'Never run that again.', withdraw: 'make' }
  expect(await desk.rule(call)).toEqual({ text: ruleTexts.yesWithdrawn(1, 'make'), exitCode: 0 })
  expect(await may()).toBe('refused')
  expect(desk.asked).toHaveLength(2)
})
