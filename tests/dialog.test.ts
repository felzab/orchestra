import type { EngineInterface, ToolCallInput, ToolCallResult } from 'claude-code'
import { expect, test } from 'claude-code/testing'
import type { LedgerEntry, Ruling } from '../mod/core/records.ts'
import { timeAt } from '../mod/core/time.ts'
import type { Answer, JsonObject } from '../mod/core/types.ts'
import { answerAsk } from '../mod/events/questions.ts'
import { makeScope } from '../mod/events/session.ts'
import { beginTurn } from '../mod/events/turn.ts'
import { noteStart } from '../mod/io/holder.ts'
import { openEntry, readOpen } from '../mod/io/ledger.ts'
import { answerCall } from '../mod/ops/do.ts'
import { makeRegistry } from '../mod/ops/registry.ts'
import { dialogTexts } from '../mod/text/dialog.ts'
import { ruleTexts } from '../mod/text/rule.ts'
import { secretStrings } from '../mod/text/secrets.ts'
import { callOf, data, faultsIn, inProject, makeCaller, me, run, worked } from './caller.ts'
import type { Engine, Given } from './engine.ts'

const now = Date.UTC(2026, 0, 2, 3, 4, 5)
const minute = 60_000
const rulingsPath = `${data}/shop/rulings.jsonl`
const ledgerPath = `${data}/shop/ledger/0001.jsonl`
// Made up and put together as the test runs, so that no scanner takes this file for a leak.
const key = ['ghp', 'Zq7Rw2Lx9Tb4'.repeat(3)].join('_')

/** A call of the ask tool with what it came to. */
interface Recorded {
  readonly e: object
  readonly result: object
}

/** A folder whose conversation holds the work `shop`, unless the test gives another. */
function folderOf(given: Given = worked(me)) {
  const engine = makeCaller({
    now,
    ...given,
    files: { '/plugin/.claude-plugin/plugin.json': '{"version":"1.0.0"}', ...given.files },
  })
  engine.state.set('heldWork', 'shop')
  return { ...engine, $: { ...engine.$, plugin: { name: 'orchestra', root: '/plugin' } } }
}

/** Puts a dialog. `closed` is Escape in a terminal, which aborts the call's signal. */
const ask = ({ $ }: Pick<Engine, '$'>, { e, result }: Recorded, plugin = 'engine'): Promise<ToolCallResult> => {
  const stop = new AbortController()
  const goOn = (): Promise<ToolCallResult> => {
    if (result === recorded.closed.result) stop.abort()
    return Promise.resolve(result as ToolCallResult)
  }
  return answerAsk($, e as ToolCallInput, { ...run, signal: stop.signal, goOn }, { plugin })
}

/** The result of a dialog with these sentences beside it. */
const beside = ({ result }: Recorded, ...context: readonly string[]) =>
  context.length === 0 ? result : { ...result, context }

const call = (questions: readonly string[], labels: readonly string[] = ['Red', 'Blue']) => ({
  tool: 'AskUserQuestion',
  questions: questions.map((question) => ({ question, options: labels.map((label) => ({ label })) })),
})

/** A dialog with these questions, each with its answer, or `null` where it has none. */
const dialogOf = (given: Readonly<Record<string, string | null>>, labels?: readonly string[]): Recorded => ({
  e: call(Object.keys(given), labels),
  result: { result: { answers: Object.fromEntries(Object.entries(given).filter(([, words]) => words !== null)) } },
})

// What the ask tool gave in the runs that checks/payloads/ holds, by the name each file ends with, as
// checks/payloads/windows/tool.call.AskUserQuestion.main.words.json. A test can import no JSON (docs/platform.md).
const [colour, size] = ['Which colour?', 'Which size?']
const own = 'None of these: "7f3" — grün & 日, please'
const both = call([colour, size])
const isError = true
const recorded = {
  words: { e: call([colour]), result: { result: { answers: { [colour]: own }, annotations: {} } } },
  note: {
    e: call([colour]),
    result: {
      result: {
        answers: { [colour]: 'Red' },
        annotations: { [colour]: { notes: 'Only for the "small" sign — grün & 日' } },
      },
    },
  },
  unanswered: { e: both, result: { result: { answers: { [colour]: 'Red' }, annotations: {} } } },
  'unanswered-marked': {
    e: both,
    result: {
      result: {
        answers: { [colour]: 'Red', [size]: '[No preference]' },
        annotations: { [size]: { unanswered: 'skipped' } },
      },
    },
  },
  'replied-in-chat': {
    e: call([colour]),
    result: {
      result: {
        answers: { [colour]: 'I wrote in the chat.' },
        annotations: { [colour]: { unanswered: 'replied_in_chat' } },
      },
    },
  },
  'timeout-selected': {
    e: both,
    result: { result: { answers: { [colour]: 'Red' }, annotations: {}, afkTimeoutMs: 60_000 } },
  },
  response: { e: both, result: { result: { answers: {}, response: own } } },
  closed: {
    e: call([colour]),
    result: { result: "Error: The user doesn't want to proceed with this tool use. The tool use was rejected", isError },
  },
  'five-options': {
    e: call([colour], ['Red', 'Blue', 'Green', 'Black', 'White']),
    result: { result: 'InputValidationError: [\n  {\n    "origin": "array",\n    "code": "too_big"', isError },
  },
}
const { unanswered } = recorded

const rulingsIn = ({ files }: Pick<Engine, 'files'>, work = 'shop'): readonly Ruling[] =>
  (files.get(`${data}/${work}/rulings.jsonl`) ?? '')
    .split('\n')
    .filter((line) => line !== '')
    .map((line) => JSON.parse(line) as Ruling)

const openIn = async ({ $ }: Pick<Engine, '$'>): Promise<readonly LedgerEntry[]> =>
  (await readOpen($, await makeScope($, run))).items

const deniedUnseen = 'Permission to use AskUserQuestion has been denied'

test('each question of a dialog is recorded with its answer as it stands, or stays open for the person', async () => {
  const refused = (result: string): Recorded => ({ e: call([colour]), result: { result, isError } })
  const cases: readonly {
    readonly dialog: keyof typeof recorded | Recorded
    readonly rulings?: readonly (readonly [string, string, string | null])[]
    readonly open?: readonly (readonly [string, string?])[]
  }[] = [
    { dialog: 'words', rulings: [[colour, own, null]] },
    { dialog: 'note', rulings: [[colour, 'Red', 'Only for the "small" sign — grün & 日']] },
    { dialog: 'unanswered', rulings: [[colour, 'Red', null]], open: [[size]] },
    { dialog: 'unanswered-marked', rulings: [[colour, 'Red', null]], open: [[size]] },
    // As a client that sends no mark gives it.
    {
      dialog: dialogOf({ [colour]: 'Red', [size]: '[No preference]' }),
      rulings: [[colour, 'Red', null]],
      open: [[size]],
    },
    { dialog: dialogOf({ [colour]: ' ' }), open: [[colour]] },
    { dialog: 'replied-in-chat', open: [[colour]] },
    { dialog: 'timeout-selected', open: [[colour], [size]] },
    {
      dialog: 'response',
      open: [
        [colour, own],
        [size, own],
      ],
    },
    {
      dialog: { e: both, result: { result: { answers: {}, response: own, annotations: { [size]: { notes: 'Small.' } } } } },
      open: [
        [colour, own],
        [size, `Small.\n${own}`],
      ],
    },
    { dialog: 'closed', open: [[colour]] },
    // Closed through a host, in words of its own, and the refusal of a `preview` in a terminal.
    { dialog: refused('Error: The person closed the dialog.'), open: [[colour]] },
    { dialog: refused("Error: InputValidationError: Only an option's label and description are shown here") },
    { dialog: 'five-options' },
    // In don't-ask mode nobody saw the question, so it counts as not put to the person.
    { dialog: refused(`Error: ${deniedUnseen} because Claude Code is running in don't ask mode.`), open: [[colour]] },
  ]
  for (const { dialog, rulings = [], open = [] } of cases) {
    const folder = folderOf()
    const given = typeof dialog === 'string' ? recorded[dialog] : dialog
    expect(await ask(folder, given)).toEqual(beside(given, ...rulings.map(() => dialogTexts.recorded([1]))))
    if (dialog === 'closed') {
      // What the handler itself still did would be cut short, so a timer does it.
      expect(await openIn(folder)).toEqual([])
      await folder.$.clock.sleep(0)
      for (let turn = 0; turn < 5000; turn += 1) await Promise.resolve()
    }
    const written = rulingsIn(folder).map(({ question, answer, note }) => [question, answer, note])
    expect([dialog, written]).toEqual([dialog, rulings])
    const left = (await openIn(folder)).map((entry) => [entry.kind, entry.holder, entry.text, entry.note, entry.askedAt])
    const at = JSON.stringify(given).includes(deniedUnseen) ? undefined : timeAt(now)
    const wanted = open.map(([text, note]) => ['question', 'person', text, note, at])
    expect([dialog, left]).toEqual([dialog, wanted])
  }
})

test('a question left open holds what its options mean once, above what the person wrote', async () => {
  const folder = folderOf()
  const options = [{ label: 'Red', description: `Costs 3, with ${key}` }, { label: 'Blue', preview: '+--+\n+--+' }]
  const e = { tool: 'AskUserQuestion', questions: [{ question: colour, options }] }
  for (const response of ['Later.', 'Not now.']) {
    // The secret was Claude's own, so the person is told of none.
    const reply = { e, result: { result: { answers: {}, response } } }
    expect(await ask(folder, reply)).toEqual(reply.result)
  }
  const means = `Red: Costs 3, with ${secretStrings.removed}\nBlue: +--+\n+--+`
  expect((await openIn(folder)).map(({ note }) => note)).toEqual([`${means}\nLater.\nNot now.`])
  // What it means is no part of an answer.
  const answered = { e, result: { result: { answers: { [colour]: 'Red' } } } }
  await ask(folder, answered)
  expect(rulingsIn(folder).map(({ note }) => note)).toEqual([null])
})

test('two answers of one dialog are two rulings on their question alone, each with what was offered', async () => {
  const folder = folderOf(worked(me, { end: '2026-01-02T03:04:05+00:00' }))
  const options = ['Red', 'Blue (recommended)']
  const dialog = dialogOf({ 'Which wall?': 'Red', 'Which door?': 'Blue (recommended)' }, options)
  expect(await ask(folder, dialog)).toEqual(beside(dialog, dialogTexts.recorded([1, 2])))
  const line = { at: timeAt(now), session: 'shop-1', options, recommended: 'Blue (recommended)', note: null }
  const none = { withdraws: null, sets: null, replaces: null }
  const shared = { ...line, ...none, reach: 'question', source: 'dialog' }
  expect(rulingsIn(folder)).toEqual([
    { ...shared, number: 1, question: 'Which wall?', answer: 'Red' },
    { ...shared, number: 2, question: 'Which door?', answer: 'Blue (recommended)' },
  ] as Ruling[])
})

test('an answer closes the open question it was given to, and a secret in it is kept nowhere and told', async () => {
  const folder = folderOf()
  const question = `Is ${key} still in use?`
  const agents = { kind: 'question', text: 'Is it blue?', holder: 'coordinator' }
  await openEntry(folder.$, await makeScope(folder.$, run), agents)
  const reply = { e: call([question, 'Is it blue?']), result: { result: { answers: {}, response: `Not ${key}.` } } }
  expect(await ask(folder, reply)).toEqual(beside(reply, dialogTexts.notKept))
  expect(await openIn(folder)).toHaveLength(3)

  const dialog = dialogOf({ 'Is it blue?': 'No', [`${question}\n\n+----+\n| No |\n+----+`]: `Yes, ${key} is.` })
  expect(await ask(folder, dialog)).toEqual(beside(dialog, dialogTexts.recorded([1, 2]), dialogTexts.notKept))
  expect((await openIn(folder)).map(({ id }) => id)).toEqual(['L-1'])
  const closes = (folder.files.get(ledgerPath) ?? '').split('\n').filter((line) => line.includes('"close"'))
  expect(closes.map((line) => (JSON.parse(line) as { evidence: string }).evidence)).toEqual(['ruling 1', 'ruling 2'])
  expect([...folder.files.values()].join('\n')).not.toContain(key)
})

test('an answer to a finding says what a yes still needs, and an answer ends the recommendation of a page nobody marked', async () => {
  const folder = folderOf()
  const entry = { kind: 'question', text: 'Is it blue?', holder: 'person' }
  await openEntry(folder.$, await makeScope(folder.$, run), { ...entry, class: 'minor' })
  // A thing an agent met beside its task has no class.
  await openEntry(folder.$, await makeScope(folder.$, run), { ...entry, text: 'Is it round?', from: 'S1-BUILD 1 B1' })
  const page = { at: timeAt(now), session: 'shop-1', options: ['fits', 'change'], recommended: 'fits', answer: 'fits' }
  const ofPage = { ...page, reach: 'question', source: 'page', withdraws: null, sets: null, note: null, replaces: null }
  const lines = [
    { number: 1, question: 'Is it blue?', marked: false },
    { number: 2, question: 'Is it round?', marked: true },
    { number: 3, question: 'Is it cheap?', marked: false },
  ]
  folder.files.set(rulingsPath, lines.map((one) => `${JSON.stringify({ ...ofPage, ...one })}\n`).join(''))
  const dialog = dialogOf({ 'Is it blue?': 'No', 'Is it round?': 'No' })
  expect(await ask(folder, dialog)).toEqual(
    beside(dialog, dialogTexts.recorded([4, 5]), dialogTexts.finding('L-1', 4), dialogTexts.finding('L-2', 5)),
  )
  // The chat's words name the question themselves, or nothing is known of it.
  for (const question of ['Is it cheap?', undefined]) {
    const input = { words: 'No.', reach: 'question', ...(question === undefined ? {} : { question }) }
    await answerCall(folder.$, makeRegistry(folder.$), callOf('rule', 'coordinator', input), run)
  }
  expect(rulingsIn(folder).slice(3).map(({ replaces }) => replaces)).toEqual([1, null, 3, null])
})

test('words in the chat bring the names of the questions open for the person, put to them or not, for settle to close', async () => {
  const folder = folderOf()
  const call = (operation: string, input: JsonObject): Promise<Answer> =>
    answerCall(folder.$, makeRegistry(folder.$), callOf(operation, 'coordinator', input), run)
  // One is an agent's, and one is still to be asked, as a question kept while the person was away.
  for (const holder of ['coordinator', 'person'])
    await openEntry(folder.$, await makeScope(folder.$, run), { kind: 'question', text: 'Is it round?', holder })
  await ask(folder, recorded.closed)
  await folder.$.clock.sleep(0)
  for (let turn = 0; turn < 5000; turn += 1) await Promise.resolve()

  const words = { words: 'The red one.', question: colour, reach: 'question' }
  const { text } = await call('rule', words)
  expect(text).toBe(
    `${ruleTexts.taken(1, 'question')}\n\n${ruleTexts.stillOpen(1, [{ id: 'L-2', text: 'Is it round?' }, { id: 'L-3', text: colour }])}`,
  )
  expect((await openIn(folder)).map(({ id }) => id)).toEqual(['L-1', 'L-2', 'L-3'])
  const closed = await call('settle', {
    close: ['L-2', 'L-3'].map((id) => ({ id, how: 'ruled', evidence: 'ruling 1' })),
  })
  expect(closed.exitCode).toBe(0)
  expect((await call('rule', words)).text).toBe(ruleTexts.taken(2, 'question'))
})

test('a dialog that is none of the work leaves no ruling, no open question, no kept answer and no fault', async () => {
  const ended = worked(me)
  const workPath = `${data}/shop/work.json`
  const record = { ...(JSON.parse(ended.files?.[workPath] ?? '') as object), end: { at: timeAt(now), how: 'done' } }
  const cases: readonly {
    readonly name: string
    readonly given?: Given
    readonly plugin?: string
    readonly state?: object
  }[] = [
    { name: "orchestra's own", plugin: 'orchestra@inline' },
    { name: "another plugin's", plugin: 'other' },
    { name: "the set-up's", state: { setUpOpen: 1 } },
    { name: "the set-up's behind a start", state: { setUpOpen: 1, typedStart: { page: 'start', turnId: 'one' } } },
    { name: 'behind the end', given: { files: { ...ended.files, [workPath]: JSON.stringify(record) } } },
    { name: 'after another conversation took the folder', given: worked('another') },
    { name: 'a plain chat', given: {}, state: { heldWork: null } },
  ]
  for (const { name, given, plugin, state = {} } of cases) {
    const folder = folderOf(given)
    for (const [field, value] of Object.entries(state)) folder.state.set(field, value)
    const before = [...folder.files]
    expect([name, await ask(folder, unanswered, plugin)]).toEqual([name, unanswered.result])
    expect([name, folder.state.get('keptAnswers'), [...folder.files]]).toEqual([name, undefined, before])
  }
})

test("the set-up's one or two dialogs leave no ruling, and the next one is the work's", async () => {
  const refused = recorded['five-options']
  // As where the turn goes on after it, so that the call was not aborted.
  const closed = { ...recorded.closed, result: { ...recorded.closed.result } }
  const cases: readonly (readonly [string, number, readonly Recorded[], number | false])[] = [
    ['one, behind a call refused for its form', 1, [refused, unanswered], false],
    ['two', 2, [unanswered, unanswered], false],
    ['the first of two alone', 2, [unanswered], 1],
    ['the first of two closed', 2, [closed], false],
    ['the second of two closed', 2, [unanswered, closed], false],
  ]
  for (const [name, count, dialogs, left] of cases) {
    const folder = folderOf()
    folder.state.set('setUpOpen', count)
    for (const dialog of dialogs) await ask(folder, dialog)
    expect([name, folder.state.get('setUpOpen')]).toEqual([name, left])
    expect([name, rulingsIn(folder).length, (await openIn(folder)).length]).toEqual([name, 0, 0])
    // Where the second was never opened, the person's next prompt begins a turn.
    if (left !== false) await beginTurn(folder.$, { text: '', turnId: 'the-next' }, run)
    await ask(folder, unanswered)
    expect([name, rulingsIn(folder).length, (await openIn(folder)).length]).toEqual([name, 1, 1])
  }
})

test('what cannot be written is said beside the answer, which goes on as it came', async () => {
  const full = (path: string) => (folder: ReturnType<typeof folderOf>) => {
    const write = (to: string, text: string): Promise<void> =>
      to.startsWith(path) ? Promise.reject(new Error('ENOSPC: no space left on device')) : folder.$.fs.write(to, text)
    return { ...folder, $: { ...folder.$, fs: { ...folder.$.fs, write } } as EngineInterface }
  }
  const held = (path: string) => (folder: ReturnType<typeof folderOf>) => {
    folder.holdFile(path, 'EBUSY', Infinity)
    return folder
  }
  const without = (path: string) => (folder: ReturnType<typeof folderOf>) => {
    folder.files.delete(path)
    return folder
  }
  const { unrecorded, questions, recorded: numbered } = dialogTexts
  const cases = [
    { spoil: held(rulingsPath), said: [unrecorded], left: [0, 1], faults: 0 },
    { spoil: full(rulingsPath), said: [unrecorded], left: [0, 1], faults: 1 },
    { spoil: held(ledgerPath), said: [numbered([1]), questions([1])], left: [1, 0], faults: 0 },
    { spoil: full(ledgerPath), said: [numbered([1]), questions([1])], left: [1, 0], faults: 1 },
    // As where the first `open` stopped before it wrote the record.
    { spoil: without(`${data}/shop/work.json`), said: [unrecorded, questions([])], left: [0, 0], faults: 0 },
  ]
  for (const { spoil, said, left, faults } of cases) {
    const folder = spoil(folderOf())
    expect(await ask(folder, unanswered)).toEqual(beside(unanswered, ...said))
    expect([rulingsIn(folder).length, (await openIn(folder)).length]).toEqual(left)
    expect(faultsIn(folder)).toHaveLength(faults)
  }
  // The question left open is answered while its entry cannot be read, or not be closed.
  const shut = (folder: ReturnType<typeof folderOf>) => {
    const read = (path: string): Promise<string> =>
      path.includes('/ledger/') ? Promise.reject(new Error('EBUSY: resource busy, failed: EBUSY')) : folder.$.fs.read(path)
    return { ...folder, $: { ...folder.$, fs: { ...folder.$.fs, read } } as EngineInterface }
  }
  for (const spoil of [shut, held(ledgerPath)]) {
    const folder = folderOf()
    await ask(folder, unanswered)
    const later = dialogOf({ [size]: 'Red' })
    expect(await ask(spoil(folder), later)).toEqual(beside(later, numbered([2]), questions([2])))
  }
})

const plannedSession = (number: number, state: string) => ({
  number,
  name: `shop-${String(number)}`,
  state,
  specification: null,
  preconditions: [],
})

const callOpen = ($: EngineInterface, input: JsonObject): Promise<Answer> =>
  answerCall($, makeRegistry($), callOf('open', 'coordinator', input), run)

/** Opens a work, or adds an instruction to one that is open, as the coordinator does. */
const open = ({ $ }: Pick<Engine, '$'>, work: string, sentence: string): Promise<Answer> => {
  return callOpen($, { work, kind: 'research', request: [sentence] })
}

test('answers given before a work is open are its first rulings, and none stands in the work held before', async () => {
  const folder = folderOf()
  await noteStart(folder.$, 'start')
  const dialog = dialogOf({ 'Which till?': 'The "große" & old one', 'Which key?': key, 'Which size?': null })
  expect(await ask(folder, dialog)).toEqual(beside(dialog, dialogTexts.notKept))
  await ask(folder, dialogOf({ 'Which day?': 'Monday' }))
  expect(JSON.stringify([...folder.state])).not.toContain(key)
  await folder.$.clock.sleep(minute)

  const tillPath = `${data}/till/rulings.jsonl`
  folder.holdFile(tillPath, 'EBUSY', Infinity)
  expect((await open(folder, 'till', 'Make a till.')).text).toContain(dialogTexts.keptUnwritten)
  folder.holdFile(tillPath, 'EBUSY', 0)
  // The third call finds nothing left to write.
  for (const isTold of [true, false]) {
    const { text } = await open(folder, 'till', 'Make a till.')
    expect([text.includes(dialogTexts.keptRecorded([1, 2, 3])), text.includes(dialogTexts.keptUnwritten)]).toEqual([
      isTold,
      false,
    ])
    expect(text).not.toContain('Which till?')
    expect(rulingsIn(folder, 'till').map(({ number, session, answer }) => [number, session, answer])).toEqual([
      [1, 'till-1', 'The "große" & old one'],
      [2, 'till-1', secretStrings.removed],
      [3, 'till-1', 'Monday'],
    ])
  }
  expect(folder.state.get('keptAnswers')).toEqual([])
  expect([rulingsIn(folder), await openIn(folder)]).toEqual([[], []])
})

test('answers of a start that ends in a work that stood already are named for rule, and stand in no work', async () => {
  const mine = { conversations: [{ id: me, title: null, since: timeAt(now) }] }
  const planned = { format: 1, requirements: [], items: [], sessions: [plannedSession(1, 'ended'), plannedSession(2, 'planned')] }
  const between = worked(me, { conversations: [{ id: 'other', title: null, since: timeAt(now) }], end: timeAt(now) })
  const cases: readonly { readonly given: Given; readonly input: JsonObject }[] = [
    { given: worked(me, mine), input: { work: 'shop', kind: 'research', request: ['It sells tea.'] } },
    {
      given: { files: { ...between.files, [`${data}/shop/plan.json`]: JSON.stringify(planned) } },
      input: { work: 'shop', session: 'shop-2' },
    },
  ]
  for (const { given, input } of cases) {
    const folder = inProject(folderOf(given))
    await noteStart(folder.$, 'start')
    await folder.$.clock.sleep(minute)
    await ask(folder, dialogOf({ 'Which till?': 'The old one', 'Which "key"?': 'Mine' }))
    await folder.$.clock.sleep(minute)
    const { text, exitCode } = await callOpen(folder.$, input)
    expect([exitCode, text]).toEqual([0, expect.stringContaining(dialogTexts.keptApart(['Which till?', 'Which "key"?']))])
    expect([rulingsIn(folder), folder.state.get('keptAnswers')]).toEqual([[], []])
  }
})
