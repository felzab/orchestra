import type { EngineInterface, ToolCallInput, ToolCallResult } from 'claude-code'
import { expect, test } from 'claude-code/testing'
import type { LedgerEntry, Ruling } from '../mod/core/records.ts'
import { timeAt } from '../mod/core/time.ts'
import type { Answer } from '../mod/core/types.ts'
import { answerAsk } from '../mod/events/questions.ts'
import { makeScope } from '../mod/events/session.ts'
import { noteStart } from '../mod/io/holder.ts'
import { openEntry, readOpen } from '../mod/io/ledger.ts'
import { answerCall } from '../mod/ops/do.ts'
import { makeRegistry } from '../mod/ops/registry.ts'
import { dialogTexts } from '../mod/text/dialog.ts'
import { secretStrings } from '../mod/text/secrets.ts'
import { callOf, data, faultsIn, makeCaller, me, run, worked } from './caller.ts'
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

const ask = ({ $ }: Pick<Engine, '$'>, { e, result }: Recorded, plugin = 'engine'): Promise<ToolCallResult> =>
  answerAsk($, e as ToolCallInput, { ...run, goOn: () => Promise.resolve(result as ToolCallResult) }, { plugin })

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
const [colour, size, fruits] = ['Which colour?', 'Which size?', 'Which fruits?']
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
  'several-comma': {
    e: call([fruits], ['Apples, red', 'Pear', 'Plum']),
    result: { result: { answers: { [fruits]: '"Apples, red", Pear' }, annotations: {} } },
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

test('each question of a dialog is recorded with its answer as it stands, or stays open for the person', async () => {
  const refused = (result: string): Recorded => ({ e: call([colour]), result: { result, isError } })
  const cases: readonly {
    readonly dialog: keyof typeof recorded | Recorded
    readonly rulings?: readonly (readonly [string, string, string | null])[]
    readonly open?: readonly (readonly [string, string?])[]
  }[] = [
    { dialog: 'words', rulings: [[colour, own, null]] },
    { dialog: 'note', rulings: [[colour, 'Red', 'Only for the "small" sign — grün & 日']] },
    { dialog: 'several-comma', rulings: [[fruits, '"Apples, red", Pear', null]] },
    { dialog: 'unanswered', rulings: [[colour, 'Red', null]], open: [[size]] },
    { dialog: 'unanswered-marked', rulings: [[colour, 'Red', null]], open: [[size]] },
    // As a client that sends no mark gives it.
    {
      dialog: dialogOf({ [colour]: 'Red', [size]: '[No preference]' }),
      rulings: [[colour, 'Red', null]],
      open: [[size]],
    },
    { dialog: 'replied-in-chat', open: [[colour]] },
    { dialog: 'timeout-selected', open: [[colour], [size]] },
    {
      dialog: 'response',
      open: [
        [colour, own],
        [size, own],
      ],
    },
    { dialog: 'closed', open: [[colour]] },
    // Closed through a host, in words of its own, and the refusal of a `preview` in a terminal.
    { dialog: refused('Error: The person closed the dialog.'), open: [[colour]] },
    { dialog: refused("Error: InputValidationError: Only an option's label and description are shown here") },
    { dialog: 'five-options' },
  ]
  for (const { dialog, rulings = [], open = [] } of cases) {
    const folder = folderOf()
    const given = typeof dialog === 'string' ? recorded[dialog] : dialog
    expect(await ask(folder, given)).toEqual(given.result)
    const written = rulingsIn(folder).map(({ question, answer, note }) => [question, answer, note])
    expect([dialog, written]).toEqual([dialog, rulings])
    const left = (await openIn(folder)).map((entry) => [entry.kind, entry.holder, entry.text, entry.note, entry.askedAt])
    const wanted = open.map(([text, note]) => ['question', 'person', text, note, timeAt(now)])
    expect([dialog, left]).toEqual([dialog, wanted])
  }
})

test('two answers of one dialog are two rulings on their question alone, each with what was offered', async () => {
  const folder = folderOf(worked(me, { end: '2026-01-02T03:04:05+00:00' }))
  const options = ['Red', 'Blue (recommended)']
  await ask(folder, dialogOf({ 'Which wall?': 'Red', 'Which door?': 'Blue (recommended)' }, options))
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
  const told = { context: [dialogTexts.notKept] }
  const reply = { e: call([question, 'Is it blue?']), result: { result: { answers: {}, response: `Not ${key}.` } } }
  expect(await ask(folder, reply)).toEqual({ ...reply.result, ...told })
  expect(await openIn(folder)).toHaveLength(3)

  const dialog = dialogOf({ 'Is it blue?': 'No', [`${question}\n\n+----+\n| No |\n+----+`]: `Yes, ${key} is.` })
  expect(await ask(folder, dialog)).toEqual({ ...dialog.result, ...told })
  expect((await openIn(folder)).map(({ id }) => id)).toEqual(['L-1'])
  const closes = (folder.files.get(ledgerPath) ?? '').split('\n').filter((line) => line.includes('"close"'))
  expect(closes.map((line) => (JSON.parse(line) as { evidence: string }).evidence)).toEqual(['ruling 1', 'ruling 2'])
  expect([...folder.files.values()].join('\n')).not.toContain(key)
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
    { name: "the set-up's", state: { setUpOpen: true } },
    { name: "the set-up's behind a start", state: { setUpOpen: true, typedStart: { page: 'start', turnId: 'one' } } },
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
  const cases = [
    { spoil: held(rulingsPath), said: dialogTexts.unrecorded, left: [0, 1], faults: 0 },
    { spoil: full(rulingsPath), said: dialogTexts.unrecorded, left: [0, 1], faults: 1 },
    { spoil: held(ledgerPath), said: dialogTexts.questions, left: [1, 0], faults: 0 },
    { spoil: full(ledgerPath), said: dialogTexts.questions, left: [1, 0], faults: 1 },
  ]
  for (const { spoil, said, left, faults } of cases) {
    const folder = spoil(folderOf())
    expect(await ask(folder, unanswered)).toEqual({ ...unanswered.result, context: [said] })
    expect([rulingsIn(folder).length, (await openIn(folder)).length]).toEqual(left)
    expect(faultsIn(folder)).toHaveLength(faults)
  }
  // The question left open is answered while its entry cannot be closed.
  const folder = folderOf()
  await ask(folder, unanswered)
  const later = dialogOf({ [size]: 'Red' })
  expect(await ask(held(ledgerPath)(folder), later)).toEqual({ ...later.result, context: [dialogTexts.questions] })
})

/** Opens a work, or adds an instruction to one that is open, as the coordinator does. */
const open = ({ $ }: Pick<Engine, '$'>, work: string, sentence: string): Promise<Answer> => {
  const input = { work, kind: 'research', request: [sentence] }
  return answerCall($, makeRegistry($), callOf('open', 'coordinator', input), run)
}

test('answers given before a work is open are its first rulings, and none stands in the work held before', async () => {
  const folder = folderOf()
  await noteStart(folder.$, 'start')
  const dialog = dialogOf({ 'Which till?': 'The "große" & old one', 'Which key?': key, 'Which size?': null })
  expect(await ask(folder, dialog)).toEqual({ ...dialog.result, context: [dialogTexts.notKept] })
  await ask(folder, dialogOf({ 'Which day?': 'Monday' }))
  expect(JSON.stringify([...folder.state])).not.toContain(key)
  await folder.$.clock.sleep(minute)

  const tillPath = `${data}/till/rulings.jsonl`
  folder.holdFile(tillPath, 'EBUSY', Infinity)
  expect((await open(folder, 'till', 'Make a till.')).text).toContain(dialogTexts.keptUnwritten)
  folder.holdFile(tillPath, 'EBUSY', 0)
  // The third call finds nothing left to write.
  for (let calls = 0; calls < 2; calls += 1) {
    expect((await open(folder, 'till', 'Make a till.')).text).not.toContain(dialogTexts.keptUnwritten)
    expect(rulingsIn(folder, 'till').map(({ number, session, answer }) => [number, session, answer])).toEqual([
      [1, 'till-1', 'The "große" & old one'],
      [2, 'till-1', secretStrings.removed],
      [3, 'till-1', 'Monday'],
    ])
  }
  expect(folder.state.get('keptAnswers')).toEqual([])
  expect([rulingsIn(folder), await openIn(folder)]).toEqual([[], []])
})

test('an answer given to a start that was called off stands in no work, though the held one gets an instruction', async () => {
  const folder = folderOf(worked(me, { conversations: [{ id: me, title: null, since: timeAt(now) }] }))
  await noteStart(folder.$, 'start')
  await folder.$.clock.sleep(minute)
  await ask(folder, dialogOf({ 'Which till?': 'The old one' }))
  expect((await open(folder, 'shop', 'It sells tea.')).exitCode).toBe(0)
  expect(rulingsIn(folder)).toEqual([])
  await noteStart(folder.$, 'start')
  await folder.$.clock.sleep(minute)
  expect((await open(folder, 'till', 'Make a till.')).exitCode).toBe(0)
  expect(rulingsIn(folder, 'till')).toEqual([])
})
