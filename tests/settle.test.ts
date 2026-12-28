// The operation `settle`: what it opens, and what an entry closes by.
import type { EngineInterface } from 'claude-code'
import { expect, test } from 'claude-code/testing'
import { keyOf, waitingFolder } from '../mod/core/paths.ts'
import type { LedgerEntry } from '../mod/core/records.ts'
import { timeAt } from '../mod/core/time.ts'
import type { JsonObject } from '../mod/core/types.ts'
import { makeScope } from '../mod/events/session.ts'
import { readOpen } from '../mod/io/ledger.ts'
import { answerCall } from '../mod/ops/do.ts'
import { makeRegistry } from '../mod/ops/registry.ts'
import { secretStrings } from '../mod/text/secrets.ts'
import { settleTexts } from '../mod/text/settle.ts'
import { callOf, data, makeCaller, me, recorded, run, worked } from './caller.ts'

const shop = `${data}/shop`
const ledger = `${shop}/ledger/0001.jsonl`
const at = recorded.createdAt

const ruling = (number: number, given: object = {}) => ({
  ...{ number, at, session: 'shop-1', question: null, options: [], recommended: null, answer: 'Yes.' },
  ...{ reach: 'work', source: 'chat', withdraws: null, sets: null, note: null, replaces: null, ...given },
})
/** What an agent found in a work that an earlier version of orchestra ran. */
const finding = { kind: 'finding', holder: 'coordinator', class: 'minor', harm: 'A sale is lost.', item: 'S1', from: 'S1-BUILD 1 F1' }
const linesOf = (lines: readonly object[]): string => lines.map((line) => `${JSON.stringify(line)}\n`).join('')

/** The work `shop` in its first session, with these entries open as L-1, L-2 and so on, and an order for `CHECK`. */
function shopWith(entries: readonly object[] = [], more: Readonly<Record<string, string>> = {}) {
  const mine = worked(me, { conversations: [{ id: me, title: null, since: at }] })
  const engine = makeCaller({
    files: {
      ...mine.files,
      [`${shop}/briefs/CHECK.md`]: 'The order.',
      [`${shop}/rulings.jsonl`]: linesOf([ruling(1), ruling(2), ruling(3), ruling(4, { withdraws: 3 }), ruling(5, { replaces: 1 })]),
      ...(entries.length === 0
        ? {}
        : { [ledger]: linesOf(entries.map((entry, index) => ({ id: `L-${String(index + 1)}`, at, event: 'open', ...entry }))) }),
      ...more,
    },
  })
  const $ = { ...engine.$, agent: { list: () => Promise.resolve([]) } } as unknown as EngineInterface
  const call = (operation: string, input: JsonObject = {}) =>
    answerCall($, makeRegistry($), callOf(operation, 'coordinator', input), { ...run })
  return {
    ...engine,
    settle: (input: JsonObject) => call('settle', input),
    status: async () => (await call('status')).text,
    open: async (): Promise<readonly LedgerEntry[]> => (await readOpen($, await makeScope($, run))).items,
    closes: () =>
      (engine.files.get(ledger) ?? '')
        .split('\n')
        .filter((line) => line.includes('"event":"close"'))
        .map((line) => JSON.parse(line) as { id: string; how: string; evidence: string })
        .map(({ id, how, evidence }) => ({ id, how, evidence })),
  }
}

test('each kind is opened with its holder, listed by status and closed, and what waits for an agent closes as moot', async () => {
  const one = shopWith([
    { kind: 'dispatch', text: 'Start CHECK-2.', holder: 'coordinator', trigger: 'slot', agent: 'CHECK-2' },
    { kind: 'message', text: 'Go on.', holder: 'coordinator', trigger: 'go-on', agent: 'CHECK' },
    { kind: 'question', text: 'Which port?', holder: 'coordinator', agent: 'CHECK' },
    { ...finding, text: 'The till is slow.' },
  ])
  const triggers = ['reported:CHECK', 'slot', 'reset', 'go-on']
  const opened: readonly (JsonObject & { kind: string; text: string; holder: string })[] = [
    { kind: 'step', text: 'Renew the certificate.', holder: 'person' },
    { kind: 'upstream', text: 'The printer driver stops.', holder: 'https://example.org/issues/7' },
    { kind: 'question', text: 'Which colour?', holder: 'person', options: ['Red', 'Blue'], recommended: 'Red' },
    ...triggers.map((trigger) => ({ kind: 'action', text: `At ${trigger}.`, holder: 'coordinator', trigger })),
  ]
  const { text } = await one.settle({ open: opened })
  expect(text.split('\n\n')).toEqual([
    settleTexts.opened(opened.map(({ kind }, index) => ({ id: `L-${String(index + 5)}`, kind }))),
    settleTexts.waitsOnThem(['L-5', 'L-7']),
  ])
  expect((await one.open()).slice(4)).toMatchObject(opened)
  const listed = await one.status()
  for (const [index, { text: said, kind, holder }] of opened.entries()) {
    const has = { coordinator: 'Claude has it', person: 'waits for you' }[holder] ?? `with: ${holder}`
    expect(listed).toContain(`- L-${String(index + 5)}: "${said}" (${kind}, ${has})`)
  }

  const words = ['moot', 'moot', 'ruled', 'fixed', 'not a defect', 'moot', 'ruled', ...triggers.map(() => 'moot')]
  const close = words.map((how, index) => ({ id: `L-${String(index + 1)}`, how, evidence: how === 'ruled' ? 'ruling 5' : 'Seen.' }))
  one.steps.length = 0
  expect((await one.settle({ close })).exitCode).toBe(0)
  // In one write, so that a kill leaves all of them open or none.
  expect(one.steps.filter((done) => done.startsWith('rename') && done.endsWith(ledger))).toHaveLength(1)
  expect(await one.open()).toEqual([])
  expect(one.closes()).toEqual(close)
})

test('a call with one thing wrong in it does nothing, and names what is wrong', async () => {
  const question = { kind: 'question', text: 'Which colour?', holder: 'person', options: ['Red', 'Blue'], recommended: 'Red' }
  const step = { kind: 'step', text: 'Renew it.', holder: 'person' }
  const one = shopWith([
    { kind: 'step', text: 'Pay the domain.', holder: 'person' },
    { kind: 'dispatch', text: 'Start CHECK.', holder: 'coordinator', trigger: 'slot', agent: 'CHECK' },
    { kind: 'claim', text: 'src/till.ts', holder: 'S1-BUILD' },
  ])
  const before = one.files.get(ledger)
  const seen = { id: 'L-1', how: 'fixed', evidence: 'Seen.' }
  const malformed: readonly (readonly [string, JsonObject])[] = [
    [settleTexts.nothingGiven, {}],
    [settleTexts.needs('open[0].trigger', 'action'), { open: [{ kind: 'action', text: 'Look.', holder: 'coordinator' }] }],
    [settleTexts.needs('open[1].options', 'question'), { open: [step, { kind: 'question', text: 'Which?', holder: 'person', recommended: 'Red' }] }],
    [settleTexts.notOf('open[0].trigger', 'step'), { open: [{ ...step, trigger: 'slot' }] }],
    [settleTexts.forPerson('open[0].holder'), { open: [{ ...question, holder: 'coordinator' }] }],
    [settleTexts.notAnOption('open[0].recommended'), { open: [{ ...question, recommended: 'Green' }] }],
    [settleTexts.apart, { close: [seen, { ...seen, id: 'old-L-1' }] }],
    [settleTexts.apart, { open: [step], close: [{ ...seen, id: 'old-L-1' }] }],
    ['"open[0].kind" takes action, step, upstream or question', { open: [{ kind: 'finding', text: 'The till is slow.', holder: 'coordinator' }] }],
    ['trigger', { open: [{ kind: 'action', text: 'Look.', holder: 'coordinator', trigger: 'landed:S1' }] }],
  ]
  for (const [says, input] of malformed) expect([input, await one.settle(input)]).toEqual([input, { exitCode: 2, text: expect.stringContaining(says) }])
  const refused: readonly (readonly [string, JsonObject])[] = [
    [settleTexts.noAgent('reported:CHECK-7'), { open: [step, { kind: 'action', text: 'Look.', holder: 'coordinator', trigger: 'reported:CHECK-7' }] }],
    [settleTexts.notOpen('L-9'), { close: [seen, { ...seen, id: 'L-9' }] }],
    [settleTexts.twice('L-1'), { close: [seen, seen] }],
    [settleTexts.onlyMoot('L-2'), { close: [{ ...seen, id: 'L-2' }] }],
    [settleTexts.notTaken('L-3', 'claim'), { close: [{ ...seen, id: 'L-3', how: 'moot' }] }],
    [settleTexts.wrongWord('L-1', 'done', ['fixed', 'not a defect', 'moot', 'ruled']), { close: [{ ...seen, how: 'done' }] }],
    [settleTexts.noEvidence('L-1'), { close: [{ id: 'L-1', how: 'fixed' }] }],
    [settleTexts.namesNoRuling('L-1'), { close: [{ ...seen, how: 'ruled', evidence: 'They said so.' }] }],
    // One was withdrawn, and nobody gave the other.
    [settleTexts.noRuling('L-1', 3), { close: [{ ...seen, how: 'ruled', evidence: 'ruling 3' }] }],
    [settleTexts.noRuling('L-1', 9), { close: [{ ...seen, how: 'ruled', evidence: 'ruling 9' }] }],
    [settleTexts.notLeft('old-L-1'), { close: [{ ...seen, id: 'old-L-1' }] }],
  ]
  for (const [says, input] of refused) expect([input, await one.settle(input)]).toEqual([input, { exitCode: 1, text: expect.stringContaining(says) }])
  expect(one.files.get(ledger)).toBe(before)
})

test('a question that is closed by a ruling older than itself is said to be so, and by a later one not', async () => {
  const later = timeAt(Date.parse(at) + 60_000)
  const one = shopWith(
    [
      { kind: 'question', text: 'May his name be told?', holder: 'coordinator', agent: 'CHECK', at: later },
      { kind: 'question', text: 'With tax?', holder: 'person', options: ['Yes', 'No'], recommended: 'Yes' },
      { kind: 'step', text: 'Pay the domain.', holder: 'person', at: later },
    ],
    // The second says what the first said before the question, for longer.
    { [`${shop}/rulings.jsonl`]: linesOf([ruling(1), ruling(2, { at: timeAt(Date.parse(later) + 60_000), replaces: 1 })]) },
  )
  const { exitCode, text } = await one.settle({ close: ['L-1', 'L-2', 'L-3'].map((id) => ({ id, how: 'ruled', evidence: 'ruling 2' })) })
  expect([exitCode, text]).toEqual([0, expect.stringContaining(settleTexts.askedLater('L-1', 2))])
  for (const id of ['L-2', 'L-3']) expect(text).not.toContain(settleTexts.askedLater(id, 2))
})

test('what an ended work left closes by its longer name, and its file goes', async () => {
  const path = `${waitingFolder({ data, cache: '' }, await keyOf('/shop'))}/old-L-1.json`
  const one = shopWith([{ kind: 'step', text: 'Pay the domain.', holder: 'person' }], {
    [path]: JSON.stringify({ ...finding, id: 'L-1', at, text: 'The till is slow.', work: 'old', movedAt: at }),
  })
  const close = (how: string, evidence: string) => ({ close: [{ id: 'old-L-1', how, evidence }] })
  expect((await one.settle(close('ruled', 'They said so.'))).text).toContain(settleTexts.namesNoRuling('old-L-1'))
  expect(one.files.has(path)).toBe(true)
  expect(await one.settle(close('fixed', 'Nobody waits for it.'))).toEqual({ exitCode: 0, text: settleTexts.closed([{ id: 'old-L-1', how: 'fixed' }]) })
  expect(one.files.has(path)).toBe(false)
  // The entry of the same number in the work at hand is another.
  expect(await one.open()).toMatchObject([{ id: 'L-1', kind: 'step' }])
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
  expect(late).toEqual({ exitCode: 1, text: expect.stringContaining(settleTexts.workEnded('shop')) })
})

test('where a file that may hold what a call names cannot be read, the refusal names that file too', async () => {
  const one = shopWith([], { [ledger]: '{"id":\n' })
  expect((await one.settle({ close: [{ id: 'L-1', how: 'moot', evidence: 'Seen.' }] })).text).toContain(ledger)
})
