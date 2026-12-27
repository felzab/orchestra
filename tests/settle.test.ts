// The operation `settle`: what it opens, what becomes of an entry, and who gets a requirement this session ends without.
import type { EngineInterface } from 'claude-code'
import { expect, test } from 'claude-code/testing'
import { isLetStand } from '../mod/core/covered.ts'
import { keyOf, logFolder, reportFile, waitingFolder } from '../mod/core/paths.ts'
import { asLedgerLine, type GivenReport, type LedgerEntry, type Plan, type Report } from '../mod/core/records.ts'
import { timeAt } from '../mod/core/time.ts'
import type { JsonObject } from '../mod/core/types.ts'
import { makeScope } from '../mod/events/session.ts'
import { closeFixed, readOpen, reopenFixed } from '../mod/io/ledger.ts'
import { answerCall } from '../mod/ops/do.ts'
import { makeRegistry } from '../mod/ops/registry.ts'
import { weighing } from '../mod/ops/settle.ts'
import { secretStrings } from '../mod/text/secrets.ts'
import { answerAgent, settleTexts } from '../mod/text/settle.ts'
import { workTexts } from '../mod/text/work.ts'
import { agentFiles, callOf, data, faultsIn, inProject, makeCaller, me, recorded, run, worked } from './caller.ts'

const shop = `${data}/shop`
const ledger = `${shop}/ledger/0001.jsonl`
const plan = `${shop}/plan.json`
const at = recorded.createdAt
const minute = 60_000

const session = (number: number, state: string) => ({
  ...{ number, name: `shop-${String(number)}`, state, specification: null, preconditions: [] },
})
const item = (id: string, given: object = {}) => ({
  ...{ id, title: id, paths: [], requirements: [], premises: [], ...given },
})
const requirement = (id: string, source: string) => ({
  ...{ id, statement: `${id} holds.`, source, proof: 'by test', kind: 'test', session: 'shop-1' },
})
const ruling = (number: number, given: object = {}) => ({
  ...{ number, at, session: 'shop-1', question: null, options: [], recommended: null, answer: 'Yes.' },
  ...{ reach: 'work', source: 'chat', withdraws: null, sets: null, note: null, replaces: null, ...given },
})
const finding = { kind: 'finding', holder: 'coordinator', class: 'minor', harm: 'A sale is lost.', likelihood: 'low' }
const linesOf = (lines: readonly object[]): string => lines.map((line) => `${JSON.stringify(line)}\n`).join('')

const openLine = (entry: object, index: number) => ({ id: `L-${String(index + 1)}`, at, event: 'open', ...entry })

/** The work `shop` in its first session, with these entries open as L-1, L-2 and so on. */
function shopWith(
  entries: readonly object[] = [],
  more: Readonly<Record<string, string>> = {},
  branch: string | null = null,
) {
  const mine = worked(me, { conversations: [{ id: me, title: null, since: at }], branch })
  const engine = inProject(makeCaller({
    files: {
      ...mine.files,
      [`${shop}/briefs/S1-BUILD.md`]: 'The order.',
      [plan]: JSON.stringify({
        format: 1,
        sessions: [session(1, 'running'), session(2, 'planned'), session(3, 'ended')],
        // Its work has landed once before.
        items: [item('S1', { landed: '0a1b2c3' }), item('S2', { dropped: 'Nobody needs it.' })],
        requirements: [
          requirement('REQ-1', 'derived: the till'),
          requirement('REQ-2', 'sentence 1, derived: the till'),
          requirement('REQ-3', 'ruling 1'),
          requirement('REQ-4', 'the request'),
          { ...requirement('REQ-5', 'derived: the till'), dropped: { ruling: 2 } },
          { ...requirement('REQ-6', 'derived: the till'), notBuilt: 'AM-1' },
        ],
      }),
      [`${shop}/rulings.jsonl`]: linesOf([ruling(1), ruling(2), ruling(3), ruling(4, { withdraws: 3 }), ruling(5, { replaces: 1 })]),
      ...(entries.length === 0 ? {} : { [ledger]: linesOf(entries.map(openLine)) }),
      ...more,
    },
  }))
  if (branch !== null) engine.made.run('/shop', ['switch', '-c', branch])
  const $ = {
    ...engine.$,
    agent: { list: () => Promise.resolve([]) },
  } as unknown as EngineInterface
  const call = (operation: string, input: JsonObject = {}) =>
    answerCall($, makeRegistry($), callOf(operation, 'coordinator', input), { ...run })
  return {
    ...engine,
    $,
    settle: (input: JsonObject) => call('settle', input),
    /** A commit on the branch that is checked out. */
    commit: (): string => {
      engine.files.set('/shop/till.ts', `${engine.files.get('/shop/till.ts') ?? ''}mended\n`)
      for (const args of [['add', 'till.ts'], ['commit', '-m', 'mend']]) engine.made.run('/shop', args)
      return engine.made.commitOf('HEAD') ?? ''
    },
    status: async () => (await call('status')).text,
    scope: () => makeScope($, run),
    open: async (): Promise<readonly LedgerEntry[]> => (await readOpen($, await makeScope($, run))).items,
    planned: () => JSON.parse(engine.files.get(plan) ?? '') as Plan,
    closes: () =>
      (engine.files.get(ledger) ?? '')
        .split('\n')
        .filter((line) => line.includes('"event":"close"'))
        .map((line) => JSON.parse(line) as { id: string; how: string; evidence: string })
        .map(({ id, how, evidence }) => [id, how, evidence]),
  }
}

test('a finding to be fixed ends with the next landing of its item, and one that is asked is a question under its id', async () => {
  const one = shopWith([
    { ...finding, class: 'important', text: 'The till is slow.' },
    { ...finding, text: 'A word is wrong.' },
    { ...finding, text: 'The till could print.', item: 'S1' },
  ])
  const before = Date.parse(at) - minute
  const question = { text: 'Shall the till print?', options: ['Yes', 'No'], recommended: 'No' }
  const { text, exitCode } = await one.settle({
    fix: [
      { id: 'L-1', item: 'S1' },
      { id: 'L-2', item: 'S1' },
    ],
    ask: [{ id: 'L-3', ...question }],
  })
  expect([exitCode, text]).toEqual([0, expect.stringContaining('L-1 to S1, L-2 to S1')])
  expect(await one.open()).toMatchObject([
    { id: 'L-1', kind: 'finding', item: 'S1' },
    { id: 'L-2', kind: 'finding', item: 'S1' },
    { id: 'L-3', kind: 'question', holder: 'person', ...question },
  ])
  expect((await one.open())[2]?.item).toBeUndefined()

  const now = await one.$.clock.now()
  const ids = async () => (await one.open()).map(({ id }) => id)
  await closeFixed(one.$, await one.scope(), 'S1', '4d5e6f7', timeAt(before))
  expect(await ids()).toEqual(['L-1', 'L-2', 'L-3'])
  await closeFixed(one.$, await one.scope(), 'S1', '4d5e6f7', timeAt(now + minute))
  expect(one.closes()).toEqual([
    ['L-1', 'fixed', '4d5e6f7'],
    ['L-2', 'fixed', '4d5e6f7'],
  ])
  await reopenFixed(one.$, await one.scope(), '4d5e6f7')
  expect((await one.open()).slice(1).map((entry) => [entry.id, entry.text, entry.item])).toEqual([
    ['L-4', `${workTexts.openAgain('L-1')}The till is slow.`, 'S1'],
    ['L-5', `${workTexts.openAgain('L-2')}A word is wrong.`, 'S1'],
  ])

  // What is left to somebody is no work of that item any more, and what gets an item again is no longer theirs to do.
  expect((await one.settle({ leave: [{ id: 'L-4', holder: 'shop-2' }] })).exitCode).toBe(0)
  await closeFixed(one.$, await one.scope(), 'S1', '8a9b0c1', timeAt(now + minute))
  const holders = async () => (await one.open()).map(({ id, holder }) => [id, holder])
  expect(await holders()).toEqual([
    ['L-3', 'person'],
    ['L-4', 'shop-2'],
  ])
  await one.settle({ fix: [{ id: 'L-4', item: 'S1', as: 'One line in the readme.' }] })
  expect((await holders())[1]).toEqual(['L-4', 'coordinator'])
  const decided = async () => (await one.open()).find(({ id }) => id === 'L-4')?.mendedAs
  expect(await decided()).toBe('One line in the readme.')
  // Given once more without the sentence, it is to be mended as whoever found it asks.
  await one.settle({ fix: [{ id: 'L-4', item: 'S1' }] })
  expect(await decided()).toBeUndefined()
})

test('a finding that was made a question closes by the rules of a finding, and any other question by a word', async () => {
  const reader = 'shop-1-REQUIREMENTS-READ-PLAN 1 F1'
  const one = shopWith([
    { ...finding, class: 'important', text: 'The till is slow.' },
    { kind: 'finding', holder: 'coordinator', text: 'The footer is old.', from: 'S1-BUILD 1 B1' },
    { ...finding, text: 'Whose money is it?', from: reader },
    { kind: 'question', text: 'With tax?', holder: 'person', options: ['Yes', 'No'], recommended: 'Yes' },
  ])
  const question = { text: 'Shall it stay?', options: ['Mend it', 'Leave it'], recommended: 'Mend it' }
  expect((await one.settle({ ask: ['L-1', 'L-2', 'L-3'].map((id) => ({ id, ...question })) })).exitCode).toBe(0)
  const close = (id: string, how = 'not a defect', evidence = 'It is fine.') => one.settle({ close: [{ id, how, evidence }] })
  expect(await close('L-1')).toEqual(refusedFor(settleTexts.notRefuted('L-1', 'important')))
  expect(await close('L-2')).toEqual(refusedFor(settleTexts.notWeighed('L-2', true)))
  expect(await close('L-1', 'ruled', 'They said so.')).toEqual(refusedFor(settleTexts.namesNoRuling('L-1')))
  expect((await one.settle({ weigh: [{ id: 'L-1', class: 'minor' }] })).text).toContain(settleTexts.tooLow('L-1', 'minor', 'important'))
  expect((await one.settle({ weigh: [{ id: 'L-2', class: 'minor' }] })).exitCode).toBe(0)
  // By the bare number nobody finds which ruling ended it, and ruling 3 was taken back.
  expect(await close('L-4', 'ruled', '5')).toEqual(refusedFor(settleTexts.namesNoRuling('L-4')))
  expect(await close('L-4', 'ruled', 'ruling 3')).toEqual(refusedFor(settleTexts.noRuling('L-4', 3)))
  for (const [id, how, evidence] of [['L-1', 'ruled', 'ruling 5'], ['L-2'], ['L-3'], ['L-4']] as const) {
    expect([id, (await close(id, how, evidence)).exitCode]).toEqual([id, 0])
  }
})

test('a question that is closed by a ruling older than itself is said to be so, and by a later one not', async () => {
  const later = timeAt(Date.parse(at) + minute)
  const one = shopWith(
    [
      { kind: 'question', text: 'May his name be told?', holder: 'coordinator', agent: 'S1-BUILD', at: later },
      { kind: 'question', text: 'With tax?', holder: 'person', options: ['Yes', 'No'], recommended: 'Yes' },
      { ...finding, text: 'The door is shut.', at: later },
    ],
    // The second says what the first said before the question, for longer.
    { [`${shop}/rulings.jsonl`]: linesOf([ruling(1), ruling(2, { at: timeAt(Date.parse(later) + minute), replaces: 1 })]) },
  )
  const { exitCode, text } = await one.settle({ close: ['L-1', 'L-2', 'L-3'].map((id) => ({ id, how: 'ruled', evidence: 'ruling 2' })) })
  expect([exitCode, text]).toEqual([0, expect.stringContaining(settleTexts.askedLater('L-1', 2))])
  for (const id of ['L-2', 'L-3']) expect(text).not.toContain(settleTexts.askedLater(id, 2))
})

test('a question of whoever read the requirements goes on to the person like what that one found, and that of another agent does not', async () => {
  const [reader, other] = ['shop-1-REQUIREMENTS-READ-PLAN', 'S1-BUILD']
  const one = shopWith([reader, other].map((agent) => ({ kind: 'question', text: 'Whose money is it?', holder: 'coordinator', agent })))
  const question = { text: 'Whose money is it, theirs or ours?', options: ['Theirs', 'Ours'], recommended: 'Theirs' }
  expect((await one.settle({ ask: [{ id: 'L-1', ...question }] })).exitCode).toBe(0)
  expect((await one.open())[0]).toMatchObject({ id: 'L-1', kind: 'question', holder: 'person', from: reader, ...question })
  // It is the person's now, and no more the coordinator's to put.
  for (const id of ['L-1', 'L-2']) expect((await one.settle({ ask: [{ id, ...question }] })).text).toContain(settleTexts.notTaken('ask', id, 'question', ['finding']))
  // The answer says what to do with it instead, and that goes through.
  const tried: readonly JsonObject[] = [{ ask: [{ id: 'L-2', ...question }] }, { leave: [{ id: 'L-2', holder: 'person' }] }]
  for (const input of tried) expect((await one.settle(input)).text).toContain(answerAgent)
  expect(await one.settle({ close: [{ id: 'L-2', how: 'ruled', evidence: 'ruling 1' }] })).toMatchObject({ exitCode: 0 })
})

test('each kind is opened with its holder, listed by status and closed, and what waits for an agent closes as moot', async () => {
  const one = shopWith([
    { kind: 'dispatch', text: 'Start CART.', holder: 'coordinator', trigger: 'slot', agent: 'CART' },
    { kind: 'message', text: 'Go on.', holder: 'coordinator', trigger: 'go-on', agent: 'TILL' },
    { kind: 'question', text: 'Which port?', holder: 'coordinator', agent: 'TILL' },
  ])
  const triggers = ['landed:S1', 'landed:S2', 'reported:S1-BUILD', 'slot', 'reset', 'go-on']
  const opened: readonly (JsonObject & { kind: string; text: string; holder: string })[] = [
    { ...finding, text: 'The till is slow.', proof: 'A run.', stage: 'whole', item: 'S1' },
    { kind: 'step', text: 'Renew the certificate.', holder: 'person' },
    { kind: 'upstream', text: 'The printer driver stops.', holder: 'https://example.org/issues/7' },
    { kind: 'question', text: 'Which colour?', holder: 'person', options: ['Red', 'Blue'], recommended: 'Red' },
    ...triggers.map((trigger) => ({ kind: 'action', text: `At ${trigger}.`, holder: 'coordinator', trigger })),
  ]
  const { text } = await one.settle({ open: opened })
  expect(text.split('\n\n')).toEqual([
    settleTexts.opened(opened.map(({ kind }, index) => ({ id: `L-${String(index + 4)}`, kind }))),
    settleTexts.waitsOnThem(['L-5', 'L-7']),
  ])
  expect((await one.open()).slice(3)).toMatchObject(opened)
  const listed = await one.status()
  for (const [index, { text: said, kind, holder }] of opened.entries()) {
    const has = { coordinator: 'Claude has it', person: 'waits for you' }[holder] ?? `with: ${holder}`
    expect(listed).toContain(`- L-${String(index + 4)}: "${said}" (${kind}, ${has}${index === 0 ? ', S1 fixes it' : ''})`)
  }

  const moved = { id: 'L-5', holder: 'shop-2' }
  expect((await one.settle({ leave: [moved] })).exitCode).toBe(0)
  expect((await one.open()).find(({ id }) => id === 'L-5')).toMatchObject({ kind: 'step', ...moved })

  const words = ['moot', 'moot', 'ruled', 'fixed', 'not a defect', 'moot', 'ruled', ...triggers.map(() => 'moot')]
  const close = words.map((how, index) => ({ id: `L-${String(index + 1)}`, how, evidence: how === 'ruled' ? 'ruling 5' : 'Seen.' }))
  one.steps.length = 0
  expect((await one.settle({ close })).exitCode).toBe(0)
  // In one write, so that a kill leaves all of them open or none.
  expect(one.steps.filter((done) => done.startsWith('rename') && done.endsWith(ledger))).toHaveLength(1)
  expect(await one.open()).toEqual([])
  expect(one.closes()).toEqual(close.map(({ id, how, evidence }) => [id, how, evidence]))
})

test('a call with one thing wrong in it does nothing, and names what is wrong', async () => {
  const one = shopWith([
    { ...finding, text: 'The till is slow.' },
    { kind: 'claim', text: 'src/till.ts', holder: 'S1-BUILD' },
    { kind: 'message', text: 'Go on.', holder: 'coordinator', trigger: 'go-on', agent: 'TILL' },
    { kind: 'step', text: 'Renew the certificate.', holder: 'person' },
    { kind: 'question', text: 'Which port?', holder: 'coordinator', agent: 'TILL' },
  ])
  const good = { id: 'L-1', how: 'fixed', evidence: '4d5e6f7' }
  const action = { kind: 'action', text: 'Look again.', holder: 'coordinator' }
  const question = { text: 'Which colour?', options: ['Red', 'Blue'], recommended: 'Red' }
  const cases: readonly (readonly [exitCode: 1 | 2, names: string, input: JsonObject])[] = [
    [1, 'L-4', { close: [good, { id: 'L-4', how: 'moot' }] }],
    [1, 'L-4', { close: [good, { id: 'L-4', how: 'moot', evidence: '  ' }] }],
    [1, '"handed off"', { close: [good, { id: 'L-4', how: 'handed off', evidence: 'shop-2' }] }],
    [1, '"Fixed"', { close: [{ ...good, how: 'Fixed' }] }],
    [1, 'L-9', { close: [good, { ...good, id: 'L-9' }] }],
    [1, 'L-1 is named twice', { close: [good], fix: [{ id: 'L-1', item: 'S1' }] }],
    [1, '"claim"', { close: [good, { ...good, id: 'L-2', how: 'moot' }] }],
    [1, 'L-3', { close: [{ ...good, id: 'L-3' }] }],
    [2, 'close[0].id', { close: [{ ...good, id: 'L-07' }] }],
    [1, 'L-4', { fix: [{ id: 'L-4', item: 'S1' }] }],
    [1, 'S9', { fix: [{ id: 'L-1', item: 'S9' }] }],
    [1, 'S2', { fix: [{ id: 'L-1', item: 'S2' }] }],
    [1, 'L-2', { ask: [{ id: 'L-2', ...question }] }],
    [2, 'ask[0].recommended', { ask: [{ id: 'L-1', ...question, recommended: 'Green' }] }],
    [2, 'ask[0].leaves', { ask: [{ id: 'L-1', ...question, leaves: 'Leave it' }] }],
    [1, 'L-5', { leave: [{ id: 'L-5', holder: 'person' }] }],
    [2, 'open[1].trigger', { open: [{ ...action, trigger: 'slot' }, action] }],
    [2, 'open[0].trigger', { open: [{ ...action, trigger: 'tomorrow' }] }],
    [2, 'open[0].trigger', { open: [{ ...action, trigger: 'landed:' }] }],
    [1, 'landed:S9', { open: [{ ...action, trigger: 'slot' }, { ...action, trigger: 'landed:S9' }] }],
    [1, 'reported:CART', { open: [{ ...action, trigger: 'reported:CART' }] }],
    [2, 'open[0].trigger', { open: [{ ...action, kind: 'step', trigger: 'slot' }] }],
    [2, 'open[0].harm', { open: [{ kind: 'finding', text: 'Slow.', holder: 'coordinator', class: 'minor' }] }],
    [2, 'open[0].holder', { open: [{ kind: 'question', holder: 'coordinator', ...question }] }],
    [2, 'open[0].kind', { open: [{ kind: 'claim', text: 'src/till.ts', holder: 'S1-BUILD' }] }],
    [2, settleTexts.apart, { close: [good, { ...good, id: 'old-L-1' }] }],
    [2, settleTexts.nothingGiven, { close: [] }],
    // Its evidence would close the finding, were the requirement not refused.
    [1, 'REQ-9', { close: [good], carry: [{ requirement: 'REQ-9', holder: 'person' }] }],
    [1, 'REQ-2', { carry: [{ requirement: 'REQ-2', holder: 'person' }] }],
    [1, 'REQ-3', { carry: [{ requirement: 'REQ-3', holder: 'shop-2' }] }],
    [1, 'REQ-4', { carry: [{ requirement: 'REQ-4', holder: 'shop-2' }] }],
    // Taken back since.
    [1, 'ruling 3', { carry: [{ requirement: 'REQ-2', holder: 'shop-2', ruling: 3 }] }],
    // The words that ask for it allow no leaving out, also under the number they got when they were widened.
    [1, 'goes there from the start, by `plan`', { carry: [{ requirement: 'REQ-3', holder: 'shop-2', ruling: 1 }] }],
    [1, 'ruling 5', { carry: [{ requirement: 'REQ-3', holder: 'shop-2', ruling: 5 }] }],
    [1, 'REQ-5', { carry: [{ requirement: 'REQ-5', holder: 'person' }] }],
    [1, 'REQ-6', { carry: [{ requirement: 'REQ-6', holder: 'person' }] }],
    ...['shop-1', 'shop-3', 'shop-9', 'coordinator'].map(
      (holder) => [1, `"${holder}"`, { carry: [{ requirement: 'REQ-1', holder }] }] as const,
    ),
  ]
  const before = [one.files.get(ledger), one.files.get(plan)]
  for (const [code, names, input] of cases) {
    const { exitCode, text } = await one.settle(input)
    expect([input, exitCode, text]).toEqual([input, code, expect.stringContaining(names)])
    expect([input, one.files.get(ledger), one.files.get(plan)]).toEqual([input, ...before])
  }
  expect(faultsIn(one)).toEqual([])
})

test('a requirement is carried to a later session, whose own it is then, or to somebody by a step that names it', async () => {
  const one = shopWith()
  const { exitCode, text } = await one.settle({
    carry: [
      { requirement: 'REQ-1', holder: 'shop-2' },
      { requirement: 'REQ-2', holder: 'person', ruling: 2 },
    ],
  })
  // The statement stands beside the id, so that a wrong number is seen.
  expect([exitCode, text]).toEqual([0, expect.stringContaining('REQ-1 holds.')])
  const held = shopWith([{ ...finding, text: 'The till is slow.' }])
  held.holdFile(ledger, 'EPERM', 1000)
  expect((await held.settle({ fix: [{ id: 'L-1', item: 'S1' }] })).exitCode).toBe(1)
  const byId = () => new Map(one.planned().requirements?.map((each) => [each.id, each]))
  expect(byId().get('REQ-1')).toMatchObject({ session: 'shop-2', carried: { holder: 'shop-2', ruling: null } })
  expect(byId().get('REQ-2')).toMatchObject({ session: 'shop-1', carried: { holder: 'person', ruling: 2 } })
  expect(byId().get('REQ-3')).toEqual(requirement('REQ-3', 'ruling 1'))
  expect(one.planned().items).toEqual([item('S1', { landed: '0a1b2c3' }), item('S2', { dropped: 'Nobody needs it.' })])
  const step = { id: 'L-1', kind: 'step', holder: 'person', requirement: 'REQ-2' }
  expect(await one.open()).toMatchObject([{ ...step, text: settleTexts.step('REQ-2', 'REQ-2 holds.') }])

  // Once more, as after a call that could not write the plan, and this time to another holder.
  one.holdFile(plan, 'EPERM', 1000)
  const again = { requirement: 'REQ-2', holder: 'https://example.org/issues/7', ruling: 2 }
  const look = { kind: 'step', text: 'Look again.', holder: 'person' }
  const half = await one.settle({ open: [look], carry: [again] })
  expect([half.exitCode, half.text]).toEqual([1, expect.stringContaining(settleTexts.carryAlone)])
  expect(await one.open()).toMatchObject([{ ...step, holder: again.holder }, look])
  one.holdFile(plan, 'EPERM', 0)
  expect((await one.settle({ carry: [again] })).exitCode).toBe(0)
  expect(byId().get('REQ-2')).toMatchObject({ carried: { holder: again.holder, ruling: 2 } })
  expect(await one.open()).toHaveLength(2)

  // A session takes it after all, so nobody else is asked to see to it.
  const back = await one.settle({
    carry: [
      { ...again, holder: 'shop-2' },
      { requirement: 'REQ-3', holder: 'shop-2', ruling: 2 },
    ],
  })
  expect(back.exitCode).toBe(0)
  expect(one.closes()).toEqual([['L-1', 'moot', 'shop-2']])
  expect(byId().get('REQ-3')).toMatchObject({ session: 'shop-2', carried: { holder: 'shop-2', ruling: 2 } })
})

test('a step that is closed as its requirement is carried on leaves whoever has it now a step of their own', async () => {
  const text = settleTexts.notShown('REQ-2', 'REQ-2 holds.')
  for (const holder of ['person', 'the bank']) {
    const one = shopWith([{ kind: 'step', text, holder: 'the club', requirement: 'REQ-2' }])
    const close = [{ id: 'L-1', how: 'moot', evidence: 'The club has closed.' }]
    expect((await one.settle({ close, carry: [{ requirement: 'REQ-2', holder, ruling: 2 }] })).exitCode).toBe(0)
    expect(one.closes()).toEqual([['L-1', 'moot', 'The club has closed.']])
    expect(await one.open()).toMatchObject([{ id: 'L-2', kind: 'step', text, holder, requirement: 'REQ-2' }])
  }
})

test('what is carried says that it is built, and still to be tried, once every item that builds it has landed', async () => {
  const [landed, waits] = [item('S1', { landed: '0a1b2c3', requirements: ['REQ-2'] }), item('S3', { requirements: ['REQ-2'] })]
  const left = item('S2', { requirements: ['REQ-2'], dropped: 'Nobody needs it.' })
  const [toDo, built, unsure] = ['Still to do, since this work did not build it: ', 'Built, and still to be tried', 'Not yet shown to be as planned: ']
  const unmet = { ...finding, text: 'Not yet met.', requirement: 'REQ-2' }
  const words = (statement: string) => ({ statement, source: 'sentence 1', proof: 'by test', kind: 'test' })
  const amended = {
    ...{ id: 'AM-1', at, reason: 'They said so.', evidence: 'ruling 1', decidedBy: 'the person', ruling: 1, specificationLines: [], costOfReversal: 'None.' },
    changes: [{ requirement: 'REQ-2', planned: words('Old.'), built: words('REQ-2 holds.') }],
  }
  for (const [state, items, holder, words, { branch = 'shop-1', entries = [], more = {} } = {}] of [
    ['none has landed', [waits], 'person', toDo],
    ['one of two has landed', [landed, waits], 'person', toDo],
    ['all that is not left out has landed', [landed, left], 'person', `${built} by you: `],
    ['somebody else is to try it', [landed], 'the bank', `${built}: `],
    ['it landed, and an agent called it not met', [landed], 'person', unsure, { entries: [unmet] }],
    ['it landed by words that were amended since', [landed], 'person', unsure, { more: { [`${shop}/amendments.jsonl`]: linesOf([amended]) } }],
    ['nothing lands without a branch', [waits], 'person', unsure, { branch: null }],
  ] as readonly (readonly [string, readonly object[], string, string, { branch?: string | null; entries?: readonly object[]; more?: Record<string, string> }?])[]) {
    const planned = JSON.parse(shopWith().files.get(plan) ?? '') as Plan
    const one = shopWith(entries, { [plan]: JSON.stringify({ ...planned, items }), ...more }, branch)
    expect([state, (await one.settle({ carry: [{ requirement: 'REQ-2', holder, ruling: 2 }] })).exitCode]).toEqual([state, 0])
    expect([state, (await one.open())[0]?.text]).toEqual([state, `${words}REQ-2 holds. (REQ-2)`])
    // It is said anew to whoever has it next.
    await one.settle({ carry: [{ requirement: 'REQ-2', holder: 'the club', ruling: 2 }] })
    expect([state, (await one.open())[0]?.text]).toEqual([state, `${words.replace(' by you', '')}REQ-2 holds. (REQ-2)`])
  }
})

/** The log of the work's folder where these rounds of the check were judged so. */
const judged = (folder: string, rounds: Readonly<Record<number, 'accepted' | 'sent-back'>>) => {
  const lines = Object.entries(rounds).map(([round, word]) => {
    const line = { at, session: 'shop-1', conversation: me, kind: 'judged', agent: 'CHECK', round: Number(round) }
    return { ...line, verdict: word, reason: null }
  })
  return { [`${logFolder(folder)}/0001.jsonl`]: linesOf(lines) }
}

/** The report of a check of findings in the work's folder, filed at this hour and accepted. */
const checked = (folder: string, hour: number, summary: string, verdicts: GivenReport['verdicts']) => {
  const lists = { done: [], requirements: [], findings: [], questions: [], notVerified: [], wrongInBrief: [], besides: [] }
  const report = { name: 'CHECK', round: hour, at: `2026-01-02T1${String(hour)}:00:00+00:00`, status: 'done', summary }
  return { [reportFile(folder, 'CHECK', hour)]: JSON.stringify({ ...report, ...lists, verdicts }), ...judged(folder, { 9: 'accepted' }) }
}
type Verdict = NonNullable<GivenReport['verdicts']>[number]
const verdict = (entry: string, word: Verdict['verdict'], more: Pick<Verdict, 'class'> = {}): Verdict => ({ entry, verdict: word, proof: 'pnpm test till', ...more })

const refusedFor = (why: string) => ({ text: expect.stringContaining(why), exitCode: 1 })

test('a finding closes only with what its word has to show, and as no defect only by the newest verdict on it', async () => {
  const unclassed = { kind: 'finding', holder: 'coordinator', harm: 'None.', likelihood: 'low' }
  const one = shopWith(
    [
      { ...finding, class: 'important', text: 'The till is slow.' },
      { ...finding, text: 'A word is wrong.' },
      { ...unclassed, text: 'The footer is old.' },
      { ...finding, class: 'optional', text: 'The till could print.' },
      { ...finding, text: 'The sum is wrong.' },
      { ...finding, text: 'The logo is old.' },
      { ...finding, text: 'The door is shut.' },
      { ...finding, text: 'The year 9999 has a week too many.' },
      { ...finding, text: 'The year 9998 has one too.' },
      { ...finding, text: 'A booking is missing.' },
      { ...finding, class: 'important', text: 'The door stays open.' },
    ],
    {
      ...checked(shop, 1, 'L-1 is confirmed, L-2 and L-3 are refuted.', [verdict('L-1', 'refuted'), verdict('L-5', 'refuted')]),
      ...checked(shop, 2, 'L-5 was wrongly refuted.', [verdict('L-5', 'confirmed')]),
      // The later word on L-9 counts, and the one on L-10 corrects something else.
      ...checked(shop, 3, 'Checked.', [verdict('L-8', 'corrected', { class: 'optional' }), verdict('L-9', 'corrected', { class: 'optional' })]),
      ...checked(shop, 4, 'Checked.', [verdict('L-9', 'corrected', { class: 'minor' }), verdict('L-10', 'corrected')]),
    },
    'shop-1',
  )
  const mended = one.commit()
  one.made.run('/shop', ['switch', '-c', 'other'])
  const elsewhere = one.commit()
  one.made.run('/shop', ['switch', 'shop-1'])
  const no = 'not a defect'
  const reason = 'A receipt is sent by mail.'
  const cases: readonly (readonly [id: string, how: string, evidence: string, refusal: string])[] = [
    ['L-1', no, ' ', settleTexts.noEvidence('L-1', { how: no, class: 'important' })],
    ['L-4', no, '', settleTexts.noEvidence('L-4', { how: no, class: 'optional' })],
    ['L-5', 'fixed', '', settleTexts.noEvidence('L-5', { how: 'fixed' })],
    ['L-5', 'fixed', 'Seen.', settleTexts.namesNoCommit('L-5')],
    // A run by its day and a mistyped name are no commits, and nor is one that lies elsewhere alone.
    ['L-5', 'fixed', 'see run 20261226', settleTexts.unknownCommit('L-5', ['20261226'], true)],
    ['L-5', 'fixed', elsewhere, settleTexts.unknownCommit('L-5', [elsewhere], true)],
    ['L-6', 'moot', '', settleTexts.noEvidence('L-6', { how: 'moot' })],
    ['L-7', 'ruled', '', settleTexts.noEvidence('L-7', { how: 'ruled' })],
    ['L-7', 'ruled', 'They said so.', settleTexts.namesNoRuling('L-7')],
    // It was taken back.
    ['L-7', 'ruled', 'ruling 3', settleTexts.noRuling('L-7', 3)],
    ['L-2', no, '', settleTexts.noEvidence('L-2', { how: no, class: 'minor' })],
    ['L-3', no, reason, settleTexts.notWeighed('L-3', true)],
    // A check upheld it after another had refuted it, so its class no longer counts.
    ['L-5', no, reason, settleTexts.notRefuted('L-5', 'minor')],
    ['L-11', no, reason, settleTexts.notRefuted('L-11', 'important')],
  ]
  for (const [id, how, evidence, refusal] of cases) {
    expect([id, how, await one.settle({ close: [{ id, how, evidence }] })]).toEqual([id, how, refusedFor(refusal)])
  }
  for (const id of ['L-9', 'L-10']) {
    expect([id, await one.settle({ close: [{ id, how: no, evidence: reason }] })]).toEqual([id, refusedFor(settleTexts.notRefuted(id, 'minor'))])
  }
  // What is missing is said in words of its own for each.
  expect(new Set(cases.map(([id, , , refusal]) => refusal.replace(id, ''))).size).toBe(cases.length - 1)

  // One may be weighed and closed at once, by the class it gets.
  const both = (weight: string) => one.settle({ weigh: [{ id: 'L-3', class: weight }], close: [{ id: 'L-3', how: no, evidence: reason }] })
  expect(await both('important')).toEqual(refusedFor(settleTexts.notRefuted('L-3', 'important')))
  expect([(await both('minor')).exitCode, one.closes()]).toEqual([0, [['L-3', no, reason]]])

  const good = [
    ['L-1', no, 'The verdict of CHECK.'],
    // Without a check, what is not important closes by a reason.
    ['L-2', no, reason],
    ['L-4', no, reason],
    ['L-5', 'fixed', mended],
    ['L-6', 'moot', 'git grep logo'],
    ['L-7', 'ruled', 'ruling 5'],
    ['L-8', no, 'CHECK corrected it to optional, and nobody books for that year.'],
  ]
  const { exitCode } = await one.settle({ close: good.map(([id = '', how = '', evidence = '']) => ({ id, how, evidence })) })
  expect([exitCode, one.closes()]).toEqual([0, [['L-3', no, reason], ...good]])

  // What a writer mended counts before it has landed.
  const early = shopWith([{ ...finding, text: 'The sum is wrong.' }], agentFiles('a7', 'S1-FIX', { branch: 'other' }), 'shop-1')
  early.made.run('/shop', ['switch', '-c', 'other'])
  const close = [{ id: 'L-1', how: 'fixed', evidence: `Mended by ${early.commit().slice(0, 9)}.` }]
  early.made.run('/shop', ['switch', 'shop-1'])
  expect((await early.settle({ close })).exitCode).toBe(0)
})

test('a verdict closes nothing before its report is accepted, nor once whoever found it gives it another class', async () => {
  const [no, other] = [{ id: 'L-1', how: 'not a defect', evidence: 'CHECK refuted it.' }, { class: 'important' }]
  const refuted = checked(shop, 3, 'Checked.', [verdict('L-1', 'refuted')])
  const optional = checked(shop, 3, 'Checked.', [verdict('L-1', 'corrected', { class: 'optional' })])
  const changed = (hour: number, fields: object) => ({ id: 'L-1', at: `2026-01-02T1${String(hour)}:30:00+00:00`, event: 'change', ...fields })
  const cases: readonly (readonly [string, Readonly<Record<string, string>>, readonly object[], boolean])[] = [
    ['accepted', refuted, [], true],
    ['not judged yet', { ...refuted, ...judged(shop, { 2: 'accepted' }) }, [], false],
    ['sent back', { ...refuted, ...judged(shop, { 3: 'sent-back', 4: 'accepted' }) }, [], false],
    ['its class changed before', refuted, [changed(2, other)], true],
    ['its class changed since', refuted, [changed(4, other)], false],
    ['something else changed since', refuted, [changed(4, { holder: 'person' })], true],
    // Judged before `judge` entered a corrected class.
    ['made optional, which stands in no line', optional, [], true],
    ['made optional, and its class changed since', optional, [changed(4, other)], false],
    ['made optional, and then confirmed', { ...optional, ...checked(shop, 4, 'Checked.', [verdict('L-1', 'confirmed')]) }, [], false],
  ]
  for (const [state, files, changes, isClosed] of cases) {
    const lines = linesOf([openLine({ ...finding, class: 'important', text: 'The till is slow.' }, 0), ...changes])
    const one = shopWith([], { ...files, [ledger]: lines })
    expect([state, (await one.settle({ close: [no] })).exitCode, one.closes().length]).toEqual([state, isClosed ? 0 : 1, isClosed ? 1 : 0])
  }
})

test('a finding is weighed higher under its own id, and never lower than whoever found it or a check of it said', async () => {
  const [found, unclassed] = [{ ...finding, from: 'S1-READ 1 F1', stage: 'whole', item: 'S1' }, { kind: 'finding', holder: 'coordinator', from: 'S1-READ 1 B1' }]
  const one = shopWith(
    [
      { ...found, text: 'The sum is off.' },
      { ...unclassed, text: 'A name is in Git.' },
      { ...found, text: 'The till is slow.' },
      { kind: 'step', text: 'Renew the certificate.', holder: 'person' },
    ],
    checked(shop, 1, 'Checked.', [verdict('L-3', 'corrected', { class: 'important' })]),
  )
  const weigh = (id: string, weight: string) => one.settle({ weigh: [{ id, class: weight }] })
  const refusals: readonly (readonly [string, string, string])[] = [
    ['L-1', 'optional', settleTexts.tooLow('L-1', 'optional', 'minor')],
    ['L-2', 'optional', settleTexts.tooLow('L-2', 'optional', undefined)],
    ['L-3', 'minor', settleTexts.tooLow('L-3', 'minor', 'important')],
    ['L-4', 'minor', settleTexts.notTaken('weigh', 'L-4', 'step', ['finding'])],
  ]
  for (const [id, weight, refusal] of refusals) expect([id, await weigh(id, weight)]).toEqual([id, refusedFor(refusal)])
  expect(await one.settle({ weigh: [{ id: 'L-1', class: 'important' }, { id: 'L-1', class: 'minor' }] })).toEqual(refusedFor(settleTexts.twice('L-1')))

  const both = [{ id: 'L-1', class: 'important' }, { id: 'L-2', class: 'minor' }]
  expect(await one.settle({ weigh: both })).toEqual({ text: settleTexts.weighed(both), exitCode: 0 })
  expect(await one.open()).toMatchObject([{ ...found, class: 'important' }, { ...unclassed, class: 'minor' }, {}, {}])
  // What it raised it takes back, down to what was said, and no lower.
  expect(await weigh('L-1', 'optional')).toEqual(refusedFor(settleTexts.tooLow('L-1', 'optional', 'minor')))
  expect((await weigh('L-1', 'minor')).exitCode).toBe(0)
  // Behind a report that cannot be read, which may hold a check, nothing gets lower.
  await weigh('L-1', 'important')
  one.files.set(reportFile(shop, 'CHECK', 1), '{')
  expect(await weigh('L-1', 'minor')).toEqual(refusedFor('CHECK.1.json'))
})

test('what the coordinator raised holds against the same said again, until whoever found it or a check says something new', () => {
  const hourOf = (hour: number): string => `2026-01-02T1${String(hour)}:00:00+00:00`
  const opened = { id: 'L-1', at: hourOf(1), event: 'open', text: 'The sum is off.', ...finding, from: 'S1-READ 1 F1' }
  const change = (hour: number, weight: string, classBy: string) => ({ id: 'L-1', at: hourOf(hour), event: 'change', class: weight, classBy })
  const raised = change(3, 'important', 'coordinator')
  const reopened = { ...opened, id: 'L-2', at: hourOf(4), text: `${workTexts.openAgain('L-1')}The sum is off.`, class: 'important', classBy: 'coordinator' }
  const cases: readonly (readonly [string, readonly object[], Readonly<Record<string, string>>, string])[] = [
    ['raised', [opened, raised], {}, 'important'],
    ['open again under another id', [opened, raised, { id: 'L-1', at: hourOf(4), event: 'close', how: 'fixed', evidence: '4d5e6f7' }, reopened], {}, 'important'],
    ['a check before it', [opened, raised], checked(shop, 2, 'Checked.', [verdict('L-1', 'corrected', { class: 'minor' })]), 'important'],
    ['a check since that names no class', [opened, raised], checked(shop, 4, 'Checked.', [verdict('L-1', 'confirmed')]), 'important'],
    ['a check since that names one', [opened, raised], checked(shop, 4, 'Checked.', [verdict('L-1', 'corrected', { class: 'minor' })]), 'minor'],
    ['its finder gives another since', [opened, raised, change(4, 'optional', 'S1-READ 2 F1')], {}, 'optional'],
    // Filed before it was weighed, and judged only behind it.
    ['a check calls it more than it was weighed as', [{ ...opened, class: undefined }, change(3, 'minor', 'coordinator')], checked(shop, 2, 'Checked.', [verdict('L-1', 'confirmed', { class: 'important' })]), 'important'],
  ]
  for (const [state, all, files, expected] of cases) {
    const lines = all.flatMap((line) => { const read = asLedgerLine(JSON.parse(JSON.stringify(line)) as JsonObject); return read.kind === 'fits' ? [read.value] : [] })
    const reports = Object.entries(files).flatMap(([path, text]) => (path.includes('/reports/') ? [JSON.parse(text) as Report] : []))
    const log = [{ at, session: 'shop-1', conversation: me, kind: 'judged', agent: 'CHECK', round: 9, verdict: 'accepted', reason: null }] as const
    expect([state, lines.length, weighing({ reports, log, lines })(lines.at(-1)?.id ?? '').class]).toEqual([state, all.length, expected])
  }
})

test('what an ended work left closes by the same evidence, and as no defect by a verdict of either work', async () => {
  const left = { ...finding, class: 'important', id: 'L-1', at, text: 'The till is slow.', work: 'old', movedAt: at }
  const list = waitingFolder({ data, cache: '', passedOver: [] }, await keyOf('/shop'))
  const old = { ...recorded, name: 'old', sessions: recorded.sessions.map((each) => ({ ...each, branch: 'old-1' })) }
  const leftBy = (reports: Readonly<Record<string, string>>) =>
    shopWith([], { [`${list}/old-L-1.json`]: JSON.stringify(left), [`${data}/old/work.json`]: JSON.stringify(old), ...reports })
  const close = (how: string, evidence: string) => ({ close: [{ id: 'old-L-1', how, evidence }] })
  const refuted = close('not a defect', 'The verdict of CHECK.')
  // The entry of the same number in the work at hand is another.
  const one = leftBy(checked(shop, 1, 'Done.', [verdict('L-1', 'refuted')]))
  for (const [input, refusal] of [
    [refuted, settleTexts.notRefuted('old-L-1', 'important')],
    [close('ruled', 'They said so.'), settleTexts.namesNoRuling('old-L-1')],
    [close('fixed', 'Done.'), settleTexts.namesNoCommit('old-L-1')],
    [close('fixed', 'see run 20261226'), settleTexts.unknownCommit('old-L-1', ['20261226'], false)],
  ] as const) {
    expect(await one.settle(input)).toEqual(refusedFor(refusal))
  }
  // Its own branch may be gone, so a commit on any counts.
  expect((await one.settle(close('fixed', one.commit()))).exitCode).toBe(0)
  // Nobody can be ordered in a work that has ended, so an agent of the work at hand says it by the longer name.
  const said = [
    checked(`${data}/old`, 1, 'Done.', [verdict('L-1', 'refuted')]),
    checked(shop, 1, 'Done.', [verdict('old-L-1', 'refuted')]),
  ]
  for (const reports of said) expect((await leftBy(reports).settle(refuted)).exitCode).toBe(0)
})

test('a question beside findings the person holds names them, so that one it covers is not put to them twice', async () => {
  const held = (count: number) => Array.from({ length: count }, (_, at) => ({ ...finding, text: `Fault ${String(at)}`, holder: 'person' }))
  const question = { text: 'Does the look fit?', options: ['Yes', 'No'], recommended: 'Yes' }
  const asks = { open: [{ kind: 'question', holder: 'person', ...question }] }
  // Neither what may stay nor what Claude has is asked about.
  const others = [{ ...finding, text: 'It may stay.', holder: 'person', ruling: 2 }, { ...finding, text: 'It is slow.' }]
  for (const [entries, input, says] of [
    [held(2), asks, 'Where L-3 covers a finding that the person holds (L-1, L-2), close that finding with `settle` as `moot`, with the number of the question as its evidence, so that they are not asked twice.'],
    [held(7), { ask: [{ id: 'L-7', ...question }] }, 'Where L-7 covers a finding that the person holds (L-1, L-2, L-3, L-4, L-5 and 1 more), '],
    // The question may have come first, and then only what is new with them is named.
    [[...held(1), { ...question, kind: 'question', holder: 'person' }, { ...finding, text: 'It is slow.' }], { leave: [{ id: 'L-3', holder: 'person' }] }, 'Where L-2 covers a finding that the person holds (L-3), '],
    [[...held(1), { ...question, kind: 'question', holder: 'person' }], { open: [{ kind: 'step', text: 'Order paper.', holder: 'person' }] }, null],
    [others, asks, null],
    [held(2), { open: [{ kind: 'step', text: 'Order paper.', holder: 'person' }] }, null],
  ] as const) {
    const { text, exitCode } = await shopWith(entries).settle(input)
    expect([exitCode, /Where L-\d+ covers .*/.exec(text)?.[0] ?? null]).toEqual([0, says === null ? null : (expect.stringContaining(says) as unknown)])
  }
})

test('what the person lets stay is left open with them by the number of a ruling that stands', async () => {
  const one = shopWith([{ ...finding, class: 'important', text: 'The till is slow.', item: 'S1' }])
  const leave = (ruling: number) => one.settle({ leave: [{ id: 'L-1', holder: 'person', ruling }] })
  for (const gone of [3, 9]) {
    expect([gone, await leave(gone)]).toEqual([gone, refusedFor(settleTexts.noRuling('L-1', gone))])
  }
  expect((await one.open())[0]).toMatchObject({ holder: 'coordinator', item: 'S1' })
  expect(await leave(2)).toEqual({ text: settleTexts.left([{ id: 'L-1', holder: 'person', ruling: 2 }]), exitCode: 0 })
  expect(await one.open()).toMatchObject([{ id: 'L-1', kind: 'finding', holder: 'person', ruling: 2 }])

  // Without a ruling the answer says at once that it waits on them, and what `end` would, and nothing of what `end` does
  // not wait for.
  const asReader = { ...finding, text: 'The till is slow.' }
  const cases: readonly (readonly [string, object, string, boolean])[] = [
    ['important', { ...asReader, class: 'important' }, 'person', true],
    ['weighed by nobody', { ...asReader, class: undefined, from: 'S1-REVIEW-CODE 1' }, 'person', true],
    ['for another session', { ...asReader, class: 'important' }, 'shop-2', false],
    ['a step', { kind: 'step', text: 'Renew the certificate.', holder: 'coordinator' }, 'person', false],
    ['a saving', { ...asReader, class: 'optional', from: 'shop-1-SAVINGS-READ-PLAN 1 F1' }, 'person', false],
    ['a point on the plan', { ...asReader, class: 'important', from: 'shop-1-REQUIREMENTS-READ-PLAN 1 F1' }, 'person', false],
  ]
  for (const [name, entry, holder, isSaid] of cases) {
    const { text, exitCode } = await shopWith([entry]).settle({ leave: [{ id: 'L-1', holder }] })
    const waits = holder === 'person' ? [settleTexts.waitsOnThem(['L-1'])] : []
    const says = [settleTexts.left([{ id: 'L-1', holder }]), ...waits, ...(isSaid ? [settleTexts.leftUnasked(['L-1'])] : [])]
    expect([name, exitCode, text]).toEqual([name, 0, says.join('\n\n')])
  }

  // Whatever else becomes of it ends that word, or it would count as accepted once it is with them again.
  const question = { id: 'L-1', text: 'Shall it stay?', options: ['Yes', 'No'], recommended: 'No' }
  const others: readonly JsonObject[] = [
    { fix: [{ id: 'L-1', item: 'S1' }] },
    { leave: [{ id: 'L-1', holder: 'person' }] },
    { ask: [question] },
  ]
  for (const input of others) {
    expect((await leave(2)).exitCode).toBe(0)
    expect((await one.open())[0]?.ruling).toBe(2)
    expect((await one.settle(input)).exitCode).toBe(0)
    expect([input, 'ruling' in ((await one.open())[0] ?? {})]).toEqual([input, false])
  }
})

test('what an agent met beside its task is left to nobody without a ruling, and nothing else is', async () => {
  const beside = { kind: 'finding', holder: 'coordinator', text: 'The list of rides spells one name in two ways.', from: 'S1-REVIEW-CODE 1 B1' }
  const leave = { leave: [{ id: 'L-1', holder: 'nobody' }] }
  const one = shopWith([{ ...beside, item: 'S1' }])
  expect(await one.settle(leave)).toEqual({ text: settleTexts.leftToNobody(['L-1']), exitCode: 0 })
  const [left] = await one.open()
  expect([left?.holder, left?.item, left !== undefined && isLetStand(left)]).toEqual(['nobody', undefined, true])
  expect(await one.status()).toContain('(finding, left as it is by Claude, since it lies outside what you asked for)')

  // What it turns out to matter after all counts again.
  expect((await one.settle({ weigh: [{ id: 'L-1', class: 'important' }] })).exitCode).toBe(0)
  expect((await one.open()).filter(isLetStand)).toEqual([])

  const others: readonly (readonly [string, object, JsonObject])[] = [
    ['with a class', { ...beside, class: 'optional' }, {}],
    ['weighed in the same call', beside, { weigh: [{ id: 'L-1', class: 'minor' }] }],
    ['on a requirement', { ...beside, requirement: 'REQ-1' }, {}],
    ['a finding of its task', { ...beside, from: 'S1-REVIEW-CODE 1 F1' }, {}],
    ["the coordinator's own", { ...beside, from: undefined }, {}],
    ['a step', { ...beside, kind: 'step' }, {}],
  ]
  for (const [name, entry, more] of others) {
    const other = shopWith([entry])
    expect([name, await other.settle({ ...leave, ...more })]).toEqual([name, refusedFor(settleTexts.notToNobody('L-1'))])
    expect([name, (await other.open())[0]?.holder]).toEqual([name, 'coordinator'])
  }
})

test('whatever a call gives to the person is to be named in the reply that ends the turn', async () => {
  const one = shopWith([{ ...finding, text: 'The till is slow.' }, { ...finding, text: 'A word is wrong.' }, { ...finding, text: 'It could print.' }])
  const question = { options: ['Yes', 'No'], recommended: 'No' }
  const { text, exitCode } = await one.settle({
    open: [
      { kind: 'step', text: 'Renew the certificate.', holder: 'person' },
      { kind: 'step', text: 'Order the paper.', holder: 'coordinator' },
      { kind: 'question', text: 'Shall it ring?', holder: 'person', ...question },
    ],
    ask: [{ id: 'L-1', text: 'Shall it be faster?', ...question }],
    leave: [{ id: 'L-2', holder: 'person' }, { id: 'L-3', holder: 'shop-2' }],
    carry: [{ requirement: 'REQ-1', holder: 'person' }],
  })
  expect([exitCode, text.split('\n\n').filter((said) => said.includes('from now on'))]).toEqual([
    0,
    ['L-1, L-2, L-4, L-6, L-7 wait on the person from now on: the reply that ends this turn names each in plain words, unless they have answered by then.'],
  ])
})

test('a requirement that is carried ends the finding that it is not met, to whomever it goes', async () => {
  const unmet = (requirement: string) => ({ ...finding, text: `${requirement} is not met.`, requirement })
  const one = shopWith([unmet('REQ-1'), unmet('REQ-2'), unmet('REQ-3'), unmet('REQ-1')])
  const { exitCode } = await one.settle({
    close: [{ id: 'L-4', how: 'moot', evidence: 'git grep till' }],
    carry: [
      { requirement: 'REQ-1', holder: 'shop-2' },
      { requirement: 'REQ-2', holder: 'person', ruling: 2 },
    ],
  })
  expect([exitCode, one.closes()]).toEqual([
    0,
    [
      ['L-4', 'moot', 'git grep till'],
      ['L-1', 'moot', 'shop-2'],
      ['L-2', 'moot', 'person'],
    ],
  ])
  expect((await one.open()).map(({ id, kind }) => [id, kind])).toEqual([
    ['L-3', 'finding'],
    ['L-5', 'step'],
  ])
})

test('what a session takes over as not met is open there until its item lands again', async () => {
  const one = shopWith([{ ...finding, text: 'REQ-1 is not met.', requirement: 'REQ-1' }])
  const change = (file: string, to: (old: Plan & typeof recorded) => object) =>
    one.files.set(file, JSON.stringify(to(JSON.parse(one.files.get(file) ?? '') as Plan & typeof recorded)))
  const landedAs = (landed: string) =>
    change(plan, (old) => ({ ...old, items: [item('S1', { landed, requirements: ['REQ-1'] })], requirements: old.requirements?.slice(0, 1) }))
  landedAs('0a1b2c3')
  // Somebody had shown it to hold before somebody else found that it does not.
  const shown = { at, kind: 'test', what: 'pnpm test', result: '0', commit: '0a1b2c3', landing: '0a1b2c3' }
  change(plan, (old) => ({ ...old, requirements: old.requirements?.map((each) => ({ ...each, evidence: [shown] })) }))
  expect((await one.settle({ carry: [{ requirement: 'REQ-1', holder: 'shop-2' }] })).exitCode).toBe(0)
  change(`${shop}/work.json`, (old) => {
    const [first] = old.sessions
    return { ...old, sessions: [{ ...first, end: at }, { ...first, number: 2, name: 'shop-2' }] }
  })
  expect(await one.status()).toContain('The requirements: 1 still open.')
  landedAs('4d5e6f7')
  expect(await one.status()).toContain('The requirements: 1 built and not shown to hold.')
})

test('what a call says of an entry itself holds, also where it carries the requirement of that entry', async () => {
  const unmet = { ...finding, text: 'REQ-1 is not met.', requirement: 'REQ-1' }
  const step = { kind: 'step', text: 'REQ-1 is still to do.', holder: 'person', requirement: 'REQ-1' }
  const question = { text: 'Shall the till print?', options: ['Yes', 'No'], recommended: 'No' }
  for (const [entry, input, now] of [
    [unmet, { ask: [{ id: 'L-1', ...question }] }, { kind: 'question', ...question }],
    [unmet, { leave: [{ id: 'L-1', holder: 'the bank' }] }, { kind: 'finding', holder: 'the bank' }],
    [unmet, { fix: [{ id: 'L-1', item: 'S1' }] }, { kind: 'finding', item: 'S1' }],
    [step, { leave: [{ id: 'L-1', holder: 'the bank' }] }, { kind: 'step', holder: 'the bank' }],
  ] as readonly (readonly [object, JsonObject, object])[]) {
    const one = shopWith([entry])
    const { exitCode } = await one.settle({ ...input, carry: [{ requirement: 'REQ-1', holder: 'shop-2' }] })
    expect([input, exitCode, one.closes(), await one.open()]).toMatchObject([input, 0, [], [{ id: 'L-1', ...now }]])
  }
})

test('between two sessions entries are opened too, and a secret in one is taken out first', async () => {
  const between = { ...recorded, sessions: recorded.sessions.map((each) => ({ ...each, end: at })) }
  const one = shopWith([], { [`${shop}/work.json`]: JSON.stringify(between) })
  const key = `ghp_${'a1B2'.repeat(9)}`
  const { exitCode, text } = await one.settle({ open: [{ kind: 'step', text: `Renew ${key}.`, holder: 'person' }] })
  expect([exitCode, text]).toEqual([0, expect.stringContaining('"open[0].text"')])
  expect(await one.open()).toMatchObject([{ text: `Renew ${secretStrings.removed}.` }])

  one.files.set(`${shop}/work.json`, JSON.stringify({ ...between, end: { at, how: 'done' } }))
  const late = await one.settle({ close: [{ id: 'L-1', how: 'moot', evidence: 'Seen.' }] })
  expect([late.exitCode, late.text]).toEqual([1, expect.stringContaining('shop-L-7')])
})

test('where a file that may hold what a call names cannot be read, the refusal names that file too', async () => {
  const one = shopWith([], { [plan]: '{"cut', [ledger]: '{"id":\n' })
  const { text } = await one.settle({ fix: [{ id: 'L-1', item: 'S1' }] })
  expect(text).toContain(plan)
  expect(text).toContain(ledger)
})
