import type { EngineInterface } from 'claude-code'
import { expect, test } from 'claude-code/testing'
import type { Amendment, Plan, PlannedRequirement } from '../mod/core/records.ts'
import { timeAt } from '../mod/core/time.ts'
import type { Answer, JsonObject } from '../mod/core/types.ts'
import { amend } from '../mod/ops/amend.ts'
import { answerCall } from '../mod/ops/do.ts'
import { makeRegistry } from '../mod/ops/registry.ts'
import { amendTexts } from '../mod/text/amend.ts'
import { planTexts } from '../mod/text/plan.ts'
import { proveTexts } from '../mod/text/prove.ts'
import { settleTexts } from '../mod/text/settle.ts'
import { agentFiles, callOf, data, inProject, makeCaller, me, recorded, run, worked } from './caller.ts'
import type { Engine } from './engine.ts'

const shop = `${data}/shop`
const planPath = `${shop}/plan.json`
const workPath = `${shop}/work.json`
const entriesPath = `${shop}/amendments.jsonl`
const rulingsPath = `${shop}/rulings.jsonl`
const own = `${shop}/specs/shop-1.md`
const next = `${shop}/specs/shop-2.md`

const ruling = (number: number, change: JsonObject = {}): string =>
  JSON.stringify({
    ...{ number, at: recorded.createdAt, session: 'shop-1', question: null, options: [], recommended: null },
    ...{ answer: `Word ${String(number)}`, reach: 'work', source: 'chat', withdraws: null, sets: null, ...change },
  })
/** Ruling 5 widens ruling 1, and ruling 6 takes ruling 3 back. */
const rulings = [
  ...[ruling(1), ruling(2), ruling(3), ruling(4, { question: 'May the tea be cold?' })],
  ...[ruling(5, { answer: 'Word 1', replaces: 1 }), ruling(6, { withdraws: 3 })],
].join('\n')

const row = (number: number, change: Partial<PlannedRequirement> = {}): PlannedRequirement => ({
  ...{ id: `REQ-${String(number)}`, statement: `It does ${String(number)}.`, source: 'derived: the shop' },
  ...{ proof: `it did ${String(number)}`, kind: 'test', session: 'shop-1', ...change },
})
const evidence = [
  { at: recorded.createdAt, kind: 'test', what: 'pnpm test', result: '0', commit: null, landing: null },
] as const
const requirements: readonly PlannedRequirement[] = [
  row(1, { evidence }),
  row(2, { source: 'sentence 1', evidence }),
  row(3, { source: 'ruling 1, derived: the till, and its drawer' }),
  row(4, { needs: ['REQ-1'], session: 'shop-2' }),
  // It needs what needs the changed one.
  row(5, { needs: ['REQ-4'] }),
  row(6, { dropped: { ruling: 2 } }),
  row(7, { notBuilt: 'AM-9' }),
  row(13, { source: 'sentence 2', notBuilt: 'AM-9' }),
  row(12),
]
const session = { state: 'planned', preconditions: [] }
const plan = {
  format: 1,
  sessions: [
    { ...session, number: 1, name: 'shop-1', state: 'running', specification: 'specs/shop-1.md' },
    { ...session, number: 2, name: 'shop-2', specification: null },
  ],
  requirements,
}
const lineOf = (number: number, change: Partial<Record<'statement' | 'source' | 'proof', string>> = {}): string => {
  const { statement, source, proof } = {
    ...row(number),
    ...requirements.find(({ id }) => id === `REQ-${String(number)}`),
    ...change,
  }
  return `- REQ-${String(number)} · ${statement} · source: ${source} · proof: ${change.proof ?? `test: ${proof}`}`
}
const ownLines = ['# REQ-1 and the rest', '', lineOf(12), lineOf(1), 'REQ-1 comes first.', lineOf(2), lineOf(3)]
const files = {
  [planPath]: JSON.stringify(plan),
  [rulingsPath]: `${rulings}\n`,
  [own]: ownLines.join('\r\n'),
  [next]: `${lineOf(4)} · needs: REQ-1\n`,
}

/** A folder in which this conversation works on `shop`, with the files given beside; `null` takes one out. */
function folderOf(change: Readonly<Record<string, string | null>> = {}): Engine {
  const mine = worked(me, { conversations: [{ id: me, title: null, since: recorded.createdAt }] })
  const kept: Record<string, string> = {}
  for (const [path, text] of Object.entries<string | null>({ ...mine.files, ...files, ...change })) {
    if (text !== null) kept[path] = text
  }
  return makeCaller({ files: kept })
}

const why = { reason: 'The till has no drawer.', evidence: 'docs/till.md', costOfReversal: 'A day.' }
const callAmend = ({ $ }: Pick<Engine, '$'>, changes: readonly JsonObject[], over: JsonObject = {}): Promise<Answer> =>
  answerCall($, { operations: [amend($)] }, callOf('amend', 'coordinator', { ...why, changes, ...over }), run)

const planned = ({ files }: Engine, number: number): PlannedRequirement | undefined =>
  (JSON.parse(files.get(planPath) ?? '') as Plan).requirements?.find(({ id }) => id === `REQ-${String(number)}`)
const entriesIn = ({ files }: Engine): readonly Amendment[] =>
  (files.get(entriesPath) ?? '')
    .split('\n')
    .filter((line) => line !== '')
    .map((line) => JSON.parse(line) as Amendment)

test('new words stand in the plan and in the one line of the specification, and the answer names what rests on the old ones', async () => {
  const order = (id: number): string =>
    `Agent: S${String(id)}-BUILD\nJob: build\nItem: S${String(id)} · A part\n\n## Requirements\n\n${lineOf(id)}\n`
  const folder = folderOf({
    ...agentFiles('a1', 'S1-BUILD'),
    ...agentFiles('a2', 'S2-BUILD'),
    ...{ [`${shop}/briefs/S1-BUILD.md`]: order(1), [`${shop}/briefs/S2-BUILD.md`]: order(2) },
  })
  const statement = 'It does it twice.'
  const { text, exitCode } = await callAmend(folder, [{ requirement: 'REQ-1', statement }])
  expect(exitCode).toBe(0)
  // Neither what needs REQ-4 in its turn, nor this session's own specification, nor the agent of another requirement.
  expect(text).toBe(
    [
      amendTexts.recorded('AM-1', ['REQ-1']),
      'The proof of REQ-1 stays as it was: "it did 1". If it does not show the new words, amend it too.',
      amendTexts.lines([own]),
      amendTexts.needed([{ id: 'REQ-4', needs: ['REQ-1'] }]),
      amendTexts.cited([{ path: next, ids: ['REQ-1'] }]),
      amendTexts.ordered(['S1-BUILD']),
    ].join('\n\n'),
  )
  expect(planned(folder, 1)).toEqual(row(1, { statement }))
  expect(folder.files.get(own)).toBe(ownLines.with(3, lineOf(1, { statement })).join('\r\n'))
  expect(entriesIn(folder)).toEqual([
    {
      ...{ id: 'AM-1', at: timeAt(Date.UTC(2026, 0, 2, 3, 4, 5)), ...why, decidedBy: 'coordinator', ruling: null },
      changes: [
        {
          requirement: 'REQ-1',
          planned: { statement: 'It does 1.', proof: 'test: it did 1' },
          built: { statement, proof: 'test: it did 1' },
        },
      ],
      specificationLines: [lineOf(1)],
    },
  ])
})

test("a line from the person's words takes a new proof without their ruling, and the order of who builds it holds that one alone", async () => {
  const items = [{ id: 'S1', title: 'The till', paths: ['src/till.ts'], requirements: ['REQ-2'], premises: [] }]
  const sessions = plan.sessions.map((one) => ({ ...one, specification: null }))
  const folder = inProject(folderOf({ [planPath]: JSON.stringify({ ...plan, items, sessions }) }))
  const $ = { ...folder.$, plugin: { name: 'orchestra', root: '/plugin' }, agent: { list: () => Promise.resolve([]) } } as unknown as EngineInterface
  folder.files.set('/plugin/checklists/logic.md', '---\napplies: always\nperspective: [code]\n---\n\n1. Is it so?\n')
  const proof = 'pnpm test names each sale'
  const answer = await callAmend(folder, [{ requirement: 'REQ-2', statement: 'It does 2.', proof, kind: 'test' }])
  expect([answer.exitCode, answer.text]).toEqual([0, amendTexts.recorded('AM-1', ['REQ-2']) + '\n\n' + amendTexts.lines([own])])
  expect(planned(folder, 2)).toEqual(row(2, { source: 'sentence 1', proof }))
  expect(entriesIn(folder)).toMatchObject([{ decidedBy: 'coordinator', ruling: null }])
  const { exitCode, text } = await answerCall($, makeRegistry($), callOf('brief', 'coordinator', { item: 'S1', job: 'build' }), run)
  expect([exitCode, text]).toEqual([0, text])
  const order = folder.files.get(`${shop}/briefs/S1-BUILD.md`) ?? ''
  expect([order.includes(`proof: test: ${proof}`), order.includes('it did 2')]).toEqual([true, false])
})

test("a new proof of a line from the person's words goes without their ruling only where it shows no less than the old one, and never in place of their own look", async () => {
  const kinds = [['test', 'command'], ['driven', 'evaluation'], ['reading', 'look']] as const
  const proof = 'no command can tell'
  for (const [was, olds] of kinds.entries()) {
    for (const [is, news] of kinds.entries()) {
      for (const old of olds) {
        for (const kind of news) {
          const folder = folderOf({ [planPath]: JSON.stringify({ ...plan, requirements: [row(2, { source: 'sentence 1', kind: old })] }) })
          const { exitCode, text } = await callAmend(folder, [{ requirement: 'REQ-2', proof, kind }])
          const isWeaker = is > was || (old === 'look' && kind !== 'look')
          expect([old, kind, exitCode, text.includes(amendTexts.needsRuling('REQ-2', 'sentence 1'))]).toEqual([old, kind, isWeaker ? 1 : 0, isWeaker])
          expect([old, kind, planned(folder, 2)?.kind, entriesIn(folder).length]).toEqual([old, kind, isWeaker ? old : kind, isWeaker ? 0 : 1])
        }
      }
    }
  }
  // Of a line that Claude derived, their own look alone is theirs.
  const derived = (kind: 'look' | 'test') => folderOf({ [planPath]: JSON.stringify({ ...plan, requirements: [row(2, { source: 'derived: the till', kind })] }) })
  const looked = await callAmend(derived('look'), [{ requirement: 'REQ-2', proof, kind: 'reading' }])
  expect([looked.exitCode, looked.text.includes(amendTexts.ownLook('REQ-2'))]).toEqual([1, true])
  expect((await callAmend(derived('look'), [{ requirement: 'REQ-2', proof: 'they say so', kind: 'look' }])).text).not.toContain(amendTexts.ownLook('REQ-2'))
  expect((await callAmend(derived('test'), [{ requirement: 'REQ-2', proof, kind: 'reading' }])).exitCode).toBe(0)
  // With their ruling a weaker one goes.
  expect((await callAmend(folderOf(), [{ requirement: 'REQ-2', proof, kind: 'look' }], { ruling: 4 })).exitCode).toBe(0)
})

test('one entry holds each requirement a decision of the person adds, alters and drops', async () => {
  const added = row(8, { source: 'sentence 2, ruling 4' })
  const folder = folderOf({ [planPath]: JSON.stringify({ ...plan, requirements: [...requirements, added] }) })
  const changes: readonly JsonObject[] = [
    { requirement: 'REQ-8', added: true },
    { requirement: 'REQ-3', proof: 'no command can tell', kind: 'look' },
    { requirement: 'REQ-2', dropped: true },
  ]
  const { text, exitCode } = await callAmend(folder, changes, { ruling: 4 })
  expect(exitCode).toBe(0)
  expect(text).toContain(amendTexts.ruled(4, 'May the tea be cold?', 'Word 4'))
  // The plan took it up on this very ruling, so it departs from nothing.
  expect(planned(folder, 8)).toEqual(added)
  const source = 'ruling 1, ruling 4, derived: the till, and its drawer'
  expect(planned(folder, 3)).toEqual(row(3, { source, proof: 'no command can tell', kind: 'look' }))
  expect(planned(folder, 2)).toEqual({ ...row(2, { source: 'sentence 1, ruling 4', evidence }), dropped: { ruling: 4 } })
  expect(folder.files.get(own)?.split('\r\n').slice(5)).toEqual([
    lineOf(2, { statement: 'Given up, by ruling 4: It does 2.', source: 'sentence 1, ruling 4' }),
    lineOf(3, { source, proof: 'look: no command can tell' }),
  ])
  const [entry, ...others] = entriesIn(folder)
  expect(others).toEqual([])
  expect(entry).toMatchObject({ decidedBy: 'person', ruling: 4, specificationLines: [lineOf(2), lineOf(3)] })
  expect(entry?.changes.map(({ requirement, planned: was, built }) => [requirement, was?.proof, built?.proof])).toEqual([
    ['REQ-8', undefined, 'test: it did 8'],
    ['REQ-3', 'test: it did 3', 'look: no command can tell'],
    ['REQ-2', 'test: it did 2', undefined],
  ])
})

test('the last amendment of a requirement decides, and new words take back that it is not built', async () => {
  const about = { at: recorded.createdAt, event: 'open', kind: 'finding', text: 'Not yet met.', holder: 'coordinator' }
  const unmet = ['REQ-1', 'REQ-12', 'REQ-2'].map((id, index) => ({ ...about, id: `L-${String(index + 1)}`, requirement: id }))
  const ledger = `${shop}/ledger/0001.jsonl`
  const folder = folderOf({ [ledger]: unmet.map((one) => `${JSON.stringify(one)}\n`).join('') })
  expect((await callAmend(folder, [{ requirement: 'REQ-1', notBuilt: true }])).exitCode).toBe(0)
  expect(planned(folder, 1)?.notBuilt).toBe('AM-1')
  const marked = lineOf(1, { statement: 'Not built, by AM-1: It does 1.' })
  expect(folder.files.get(own)?.split('\r\n')[3]).toBe(marked)
  // The words that stood before are new ones here.
  expect((await callAmend(folder, [{ requirement: 'REQ-1', statement: 'It does 1.' }])).exitCode).toBe(0)
  expect(planned(folder, 1)).toEqual(row(1))
  expect(folder.files.get(own)).toBe(files[own])
  expect(entriesIn(folder)[1]?.specificationLines).toEqual([marked])
  // The finding that the old words are not met ends with them, and another proof alone leaves it.
  const proof = { proof: 'pnpm test', kind: 'test' }
  const changes: readonly (readonly [JsonObject, boolean])[] = [
    [proof, false],
    [{ statement: 'It does 12 twice.' }, true],
    [{ statement: 'It does 12.', ...proof }, false],
  ]
  for (const [change, isProofOld] of changes) {
    const { text, exitCode } = await callAmend(folder, [{ requirement: 'REQ-12', ...change }])
    expect([change, exitCode, text.includes('stays as it was')]).toEqual([change, 0, isProofOld])
  }
  const closes = (folder.files.get(ledger) ?? '').trim().split('\n').slice(3)
  expect(closes.map((one) => JSON.parse(one) as object)).toMatchObject([
    { id: 'L-1', event: 'close', how: 'moot', evidence: 'AM-1' },
    { id: 'L-2', event: 'close', how: 'moot', evidence: 'AM-4' },
  ])
})

test('what somebody was to do or to look at for a requirement ends once it is not built or left out, and stays under new words', async () => {
  const ledger = `${shop}/ledger/0001.jsonl`
  const step = { at: recorded.createdAt, event: 'open', kind: 'step', holder: 'person' }
  const steps = [
    { ...step, id: 'L-1', text: settleTexts.step('REQ-1', 'It does 1.'), requirement: 'REQ-1' },
    { ...step, id: 'L-2', text: 'Open it once.', requirement: 'REQ-1', note: proveTexts.leftBy(1) },
    { ...step, id: 'L-3', text: settleTexts.step('REQ-12', 'It does 12.'), requirement: 'REQ-12' },
    { ...step, id: 'L-4', text: 'Renew the certificate.' },
  ]
  for (const [name, change, over, closed] of [
    ['not built', { notBuilt: true }, {}, ['L-1', 'L-2']],
    ['left out', { dropped: true }, { ruling: 2 }, ['L-1', 'L-2']],
    ['new words', { statement: 'It does 1 twice.' }, {}, []],
  ] as const) {
    const folder = folderOf({ [ledger]: steps.map((one) => `${JSON.stringify(one)}\n`).join('') })
    const { exitCode, text } = await callAmend(folder, [{ requirement: 'REQ-1', ...change }], over)
    const closes = (folder.files.get(ledger) ?? '').trim().split('\n').slice(steps.length).map((one) => JSON.parse(one) as object)
    expect([name, exitCode, closes]).toMatchObject([name, 0, closed.map((id) => ({ id, event: 'close', how: 'moot', evidence: 'AM-1' }))])
    expect([name, text.includes(settleTexts.closed(closed.map((id) => ({ id, how: 'moot' }))))]).toEqual([name, closed.length > 0])
  }
})

test('a specification that is missing, or whose line is missing or says something else, stops nothing', async () => {
  for (const text of [null, '# Nothing yet\n', `${lineOf(1, { statement: 'It does more.' })}\n`]) {
    const folder = folderOf({ [own]: text, [next]: null })
    const answer = await callAmend(folder, [{ requirement: 'REQ-1', statement: 'It does it twice.' }])
    expect(answer.exitCode).toBe(0)
    expect(answer.text).toContain(`${own} holds no line of REQ-1`)
    expect(folder.files.get(own) ?? null).toBe(text)
    expect(entriesIn(folder)[0]?.specificationLines).toEqual([])
  }
  // While a work is planned no session has it yet, and its line stands in the list of the design.
  const list = `${shop}/design/requirements.md`
  const statement = 'It does it twice.'
  const early = folderOf({
    [planPath]: JSON.stringify({ ...plan, sessions: [], requirements: [row(1, { session: undefined })] }),
    ...{ [list]: `${lineOf(1)}\n`, [own]: null, [next]: null },
  })
  expect((await callAmend(early, [{ requirement: 'REQ-1', statement }])).text).toContain(amendTexts.lines([list]))
  expect(early.files.get(list)).toBe(`${lineOf(1, { statement })}\n`)
  expect(entriesIn(early)[0]?.specificationLines).toEqual([lineOf(1)])
  // A line there hides none that is missing in the session's own specification, and both lines are one in the entry.
  const later = folderOf({ [list]: `${lineOf(1)}\n${lineOf(2)}\n`, [own]: `${lineOf(1)}\n` })
  const left = await callAmend(later, [{ requirement: 'REQ-1', statement }, { requirement: 'REQ-2', dropped: true }], { ruling: 4 })
  const given = lineOf(2, { statement: 'Given up, by ruling 4: It does 2.', source: 'sentence 1, ruling 4' })
  expect(left.text).toContain(`${own} holds no line of REQ-2`)
  expect(left.text).toContain(`\n${given}`)
  expect(entriesIn(later)[0]?.specificationLines).toEqual([lineOf(1), lineOf(2)])

  // A work of one session has none, so nothing is said of it.
  const small = { ...plan, sessions: [], requirements: [row(1)] }
  const folder = folderOf({ [planPath]: JSON.stringify(small), [own]: null, [next]: null })
  const { text } = await callAmend(folder, [{ requirement: 'REQ-1', statement: 'It does it twice.' }])
  expect(text).toBe([amendTexts.recorded('AM-1', ['REQ-1']), amendTexts.proofStays('REQ-1', 'it did 1')].join('\n\n'))
})

test('a call that may not be made, or changes nothing, is refused by name and changes no file', async () => {
  const statement = 'It does it twice.'
  const one = (number: number, change: JsonObject = { statement }): readonly JsonObject[] => [
    { requirement: `REQ-${String(number)}`, ...change },
  ]
  const wrongs: readonly (readonly [readonly JsonObject[], JsonObject, string])[] = [
    // What the person asked for
    [one(2), {}, amendTexts.needsRuling('REQ-2', 'sentence 1')],
    [one(3), {}, amendTexts.needsRuling('REQ-3', requirements[2]?.source ?? '')],
    [one(2, { notBuilt: true }), {}, amendTexts.needsRuling('REQ-2', 'sentence 1')],
    [one(2, { statement, proof: 'it did it twice', kind: 'test' }), {}, amendTexts.needsRuling('REQ-2', 'sentence 1')],
    [one(13, { proof: 'it did it', kind: 'test' }), {}, amendTexts.needsRuling('REQ-13', 'sentence 2')],
    [one(3), { ruling: 1 }, amendTexts.notLater('REQ-3', requirements[2]?.source ?? '', 1)],
    // The same ruling by the number it got when it was widened
    [one(3), { ruling: 5 }, amendTexts.notLater('REQ-3', requirements[2]?.source ?? '', 5)],
    [one(2), { ruling: 3 }, amendTexts.notStanding('REQ-2', 3)],
    [one(2), { ruling: 9 }, amendTexts.notStanding('REQ-2', 9)],
    [one(1, { dropped: true }), {}, amendTexts.dropNeedsRuling('REQ-1')],
    // What needs no word of theirs
    [one(9), {}, amendTexts.notInPlan('changes[0]', 'REQ-9')],
    [one(9, { added: true }), {}, amendTexts.notInPlan('changes[0]', 'REQ-9')],
    [one(6), { ruling: 4 }, amendTexts.droppedAlready('REQ-6', 2)],
    [[...one(1), ...one(1, { notBuilt: true })], {}, amendTexts.twice('changes[1]', 'REQ-1')],
    [one(1, {}), {}, amendTexts.oneAlone('changes[0]')],
    [one(1, { statement, notBuilt: true }), {}, amendTexts.oneAlone('changes[0]')],
    [one(1, { proof: 'it does' }), {}, amendTexts.proofAndKind('changes[0]')],
    [one(1, { proof: 'it looks right', kind: 'look' }), {}, planTexts.noReason('"changes[0].proof"', 'look')],
    [one(1, { statement: 'It does 1.', proof: 'it did 1', kind: 'test' }), {}, amendTexts.same('changes[0]', 'REQ-1')],
    [one(7, { notBuilt: true }), {}, amendTexts.same('changes[0]', 'REQ-7')],
  ]
  for (const [changes, over, told] of wrongs) {
    const folder = folderOf()
    const before = new Map(folder.files)
    const answer = await callAmend(folder, changes, over)
    expect(answer.text).toContain(told)
    expect([told, answer.exitCode]).toEqual([told, 1])
    for (const path of [planPath, own, next, entriesPath]) expect(folder.files.get(path)).toBe(before.get(path))
  }
  // Between two sessions it would stand in no session's handback.
  const between = worked(me, { end: recorded.createdAt }).files?.[workPath] ?? null
  const waiting = folderOf({ [workPath]: between })
  expect((await callAmend(waiting, one(1))).exitCode).toBe(1)
  expect(waiting.files.has(entriesPath)).toBe(false)

  const { $ } = folderOf()
  const bare = callOf('amend', 'coordinator', { changes: one(1), evidence: why.evidence, costOfReversal: 'A day.' })
  const answer = await answerCall($, { operations: [amend($)] }, bare, run)
  expect(answer.exitCode).toBe(1)
  expect(answer.text).toContain(amendTexts.missing('reason'))

  // A line nobody can read may hold the highest number, or take the ruling back.
  for (const path of [entriesPath, rulingsPath]) {
    const folder = folderOf({ [path]: `${path === rulingsPath ? `${rulings}\n` : ''}{"id": \n` })
    const { text, exitCode } = await callAmend(folder, one(2), { ruling: 4 })
    expect([exitCode, text.includes(path), folder.files.get(planPath)]).toEqual([1, true, files[planPath]])
  }
})

test('a call that was cut off behind a write is made good by the same call, and a later one takes the next number', async () => {
  const statement = 'It does it twice.'
  const changes = [{ requirement: 'REQ-3', statement }]
  for (const cutOff of [planPath, own]) {
    const folder = folderOf()
    folder.holdFile(cutOff, 'EPERM', 1000)
    const { text, exitCode } = await callAmend(folder, changes, { ruling: 4 })
    expect([cutOff, exitCode]).toEqual([cutOff, 1])
    expect(text).toContain(amendTexts.cutShort('AM-1'))
    expect(planned(folder, 3)?.statement).toBe(cutOff === planPath ? 'It does 3.' : statement)
    expect(folder.files.get(own)).toBe(files[own])
    folder.holdFile(cutOff, 'EPERM', 0)

    // Its source names ruling 4 by now, which would refuse any other call.
    expect((await callAmend(folder, changes, { ruling: 4 })).exitCode).toBe(0)
    const source = 'ruling 1, ruling 4, derived: the till, and its drawer'
    expect(planned(folder, 3)).toEqual(row(3, { statement, source }))
    const line = lineOf(3, { statement, source })
    expect(folder.files.get(own)?.split('\r\n').at(-1)).toBe(line)
    expect(entriesIn(folder).map(({ id }) => id)).toEqual(['AM-1'])

    // Proven meanwhile, and called once more with nothing left to do.
    const proven = (JSON.parse(folder.files.get(planPath) ?? '') as Plan).requirements?.map((one) => ({ ...one, evidence }))
    folder.files.set(planPath, JSON.stringify({ ...plan, requirements: proven }))
    const again = await callAmend(folder, changes, { ruling: 4 })
    expect([again.exitCode, again.text.includes(amendTexts.already('AM-1', ['REQ-3']))]).toEqual([1, true])
    expect(planned(folder, 3)?.evidence).toEqual(evidence)

    folder.files.set(rulingsPath, `${rulings}\n${ruling(7)}\n`)
    expect((await callAmend(folder, [{ requirement: 'REQ-3', statement: 'It does it once.' }], { ruling: 7 })).exitCode).toBe(0)
    const [, second] = entriesIn(folder)
    expect([second?.id, second?.changes[0]?.planned?.statement, second?.specificationLines]).toEqual(['AM-2', statement, [line]])
    expect(planned(folder, 3)?.evidence).toBe(undefined)
  }
})

test('a secret in an amendment stands in no file', async () => {
  const key = ['ghp', 'Zq7Rw2Lx9Tb4'.repeat(3)].join('_')
  const folder = folderOf()
  await callAmend(folder, [{ requirement: 'REQ-1', statement: `It logs in with ${key}.` }], { evidence: `${key} works` })
  expect(entriesIn(folder)).toHaveLength(1)
  expect([...folder.files.values()].join('\n')).not.toContain(key)
})
