// The reading of the requirements before anybody builds: when it is due, what it holds back, and what its order holds.
import type { EngineInterface, ToolCallInput, ToolCallResult } from 'claude-code'
import { expect, test } from 'claude-code/testing'
import { type DueFacts, findWaiting, nameDue } from '../mod/core/due.ts'
import { forecastOf, type Stand } from '../mod/core/forecast.ts'
import type { Helper, LedgerEntry, LogLine, Plan, PlannedItem, Session } from '../mod/core/records.ts'
import type { JsonObject } from '../mod/core/types.ts'
import { dueLine, readWaiting } from '../mod/events/due.ts'
import { answerAsk } from '../mod/events/questions.ts'
import { makeScope } from '../mod/events/session.ts'
import { findLiveSession } from '../mod/io/holder.ts'
import { answerCall } from '../mod/ops/do.ts'
import { reviewParts } from '../mod/ops/end-review.ts'
import { end as endWork } from '../mod/ops/end.ts'
import { makeRegistry } from '../mod/ops/registry.ts'
import { briefCallTexts } from '../mod/text/brief.ts'
import { dueTexts } from '../mod/text/due.ts'
import { planReadingTexts as texts } from '../mod/text/plan-reading.ts'
import { savingsTexts } from '../mod/text/savings.ts'
import { startViewTexts } from '../mod/text/start-view.ts'
import { weekStopTexts } from '../mod/text/week-stop.ts'
import { agentFiles, callOf, data, makeCaller, me, recorded, run, worked } from './caller.ts'
import { loadLimit } from './engine.ts'
import { reviewed } from './reviewed.ts'

const [first] = recorded.sessions
if (first === undefined) throw new Error('no session')
const session: Session = { ...first, way: 'thorough' }
const at = '2026-01-02T04:00:00+00:00'
const late = '2026-01-02T05:00:00+00:00'
const reader = 'shop-1-REQUIREMENTS-READ-PLAN'

const item = (id: string, given: Partial<PlannedItem> = {}): PlannedItem => ({
  ...{ id, title: id, paths: [`src/${id}.ts`], requirements: [], premises: [] },
  ...given,
})
const planOf = (...ids: string[]): DueFacts['plan'] => ({ format: 1, sessions: [], items: ids.map((id) => item(id)) })
const helper = (name: string, given: Partial<Helper> = {}): Helper => ({
  ...{ name, session: 'shop-1', state: 'reported', report: 'a.md', type: 'orchestra:reviewer', job: 'read-plan' },
  ...{ item: 'shop-1-REQUIREMENTS', rounds: 1, dispatchedAt: at },
  ...given,
})
const line = (kind: string, given: object): LogLine => ({ ...{ at, kind, session: 'shop-1', conversation: me }, ...given })
const judged = (verdict: 'accepted' | 'sent-back', agent = reader): LogLine => line('judged', { agent, round: 1, verdict, reason: null })
const entry = (id: string, kind: string, given: Partial<LedgerEntry> = {}): LedgerEntry => ({
  ...{ id, at, kind, text: `Do ${id}`, holder: 'coordinator' },
  ...given,
})
const point = (id: string, given: Partial<LedgerEntry> = {}) => entry(id, 'finding', { class: 'important', from: `${reader} 1 F1`, ...given })
const order = (name: string): DueFacts['orders'][number] => ({
  ...{ name, item: 'shop-1-REQUIREMENTS', succeeds: null, checklists: [], job: 'read-plan', paths: [] },
})

const two: DueFacts = {
  work: { name: 'shop', kind: 'build', sessions: [session] },
  ...{ session, isWeekHeld: false, isAway: false, plan: planOf('S1', 'S2'), helpers: [], running: [], filed: [] },
  ...{ unlanded: [], entries: [], log: [], orders: [], takenBack: [], asked: [], isShut: false },
}
const said = (...sentences: readonly string[]): string => [dueTexts.opening, ...sentences].join(' ')
const ready = (...ids: readonly string[]): string => said(dueTexts.ready(ids))
const writer = helper('S9-BUILD', { type: 'orchestra:writer', job: 'build', item: 'S9' })
const landed = line('landed', { agent: null, item: 'S9', commit: 'abc', paths: [], steps: [] })
const read: Partial<DueFacts> = { helpers: [helper(reader)], filed: [`${reader}.1.json`], log: [judged('accepted')] }

test('at thorough the requirements of two parts are read before the first writer, and in no other work', () => {
  const own = { ...session, name: 'shop-2', number: 2 }
  const planning = { ...session, name: 'shop-plan', branch: null }
  const prepared: DueFacts['work'] = { name: 'shop', kind: 'build', sessions: [{ ...planning, end: at }, session] }
  // As `plan` enters a session: each says what it builds. The document of a plan session is an item, which it gives up.
  const ahead = { number: 1, name: 'shop-1', state: 'running' as const, specification: null, preconditions: [], builds: 'The till.' }
  const document = item('S0', { paths: [`${data}/shop/specs/shop-1.md`], dropped: 'It stands.' })
  const withSpecification = (...items: readonly PlannedItem[]): DueFacts['plan'] => ({ format: 1, sessions: [{ ...ahead, specification: 'specs/shop-1.md' }], items })
  const specified = withSpecification(document, item('S1'), item('S2'))
  const readBefore = helper('S0-READ-PLAN', { session: 'shop-plan', item: 'S0' })
  const quickly: DueFacts['work'] = { name: 'shop', kind: 'build', sessions: [{ ...planning, way: 'quick', end: at }, session] }
  const cases: readonly (readonly [string, Partial<DueFacts>, string])[] = [
    ['thorough, with two parts', {}, said(texts.due)],
    ['simple', { session: { ...session, way: 'simple' } }, ready('S1', 'S2')],
    ['quick', { session: { ...session, way: 'quick' } }, ready('S1', 'S2')],
    ['one part', { plan: planOf('S1') }, ready('S1')],
    ['a second one that was given up', { plan: { format: 1, sessions: [], items: [item('S1'), item('S2', { dropped: 'No.' })] } }, ready('S1')],
    ['a later session with a wish of its own', { session: own, work: { name: 'shop', kind: 'build', sessions: [{ ...session, end: at }, own] }, helpers: [writer], log: [landed] }, said(texts.due)],
    ['a session whose specification was read in the plan session', { work: prepared, plan: specified, helpers: [readBefore] }, ready('S1', 'S2')],
    ['one whose reader there broke off', { work: prepared, plan: specified, helpers: [{ ...readBefore, report: null }] }, said(texts.due)],
    ['one that a plan session prepared at quick, where nobody read it', { work: quickly, plan: specified }, said(texts.due)],
    // As the coordinator writes it, with no item. One reader holds it and the requirements.
    ['a specification written as the session began', { work: prepared, plan: withSpecification(item('S1'), item('S2')) }, said(texts.due)],
    ['the same with one part', { work: prepared, plan: withSpecification(item('S1')) }, said(texts.due)],
    ['the same once both were read', { ...read, work: prepared, plan: withSpecification(item('S1')) }, ready('S1')],
    ['a planned session without a specification', { work: prepared, plan: { ...planOf('S1', 'S2'), sessions: [ahead] } as DueFacts['plan'] }, said(texts.due)],
    ['a plan session', { session: planning, work: { name: 'shop', kind: 'plan', sessions: [planning] } }, ready('S1', 'S2')],
    ['a review', { work: { name: 'shop', kind: 'review', sessions: [session] } }, ready('S1', 'S2')],
    ['a writer who went out before', { helpers: [writer] }, ready('S1', 'S2')],
    ['one who only mended what was found, and landed', { helpers: [{ ...writer, name: 'S9-FIX', job: 'fix' }], log: [{ ...landed, agent: 'S9-FIX' }] }, said(texts.due)],
    [
      'a writer whose start waits',
      { orders: [{ ...order('S1-BUILD'), item: 'S1', job: 'build' }], entries: [entry('L-1', 'dispatch', { trigger: 'reset', agent: 'S1-BUILD' })] },
      said(dueTexts.entry('L-1', dueTexts.weekFree, 'Do L-1'), dueTexts.ready(['S2'])),
    ],
    ["a change of the coordinator's own that landed", { log: [landed] }, ready('S1', 'S2')],
  ]
  for (const [what, facts, expected] of cases) expect([what, nameDue({ ...two, ...facts }, []).line]).toEqual([what, expected])
})

test('the forecast counts the reader of a specification once, in the session that wrote it, until the first part is under way', () => {
  const next = { number: 1, name: 'shop-1', state: 'running' as const, specification: 'specs/shop-1.md', preconditions: [] }
  const document = item('S0', { paths: [`${data}/shop/specs/shop-1.md`], dropped: 'It stands.' })
  const forecast = (given: Partial<Stand>, plan: Partial<Plan> = {}) =>
    forecastOf({ kind: 'build', session, helpers: [], ...given, plan: { format: 1, sessions: [next], items: [item('S1'), item('S2')], ...plan } }, new Map([['read-plan', 15], ['build', 20]]), Date.parse(at))
  const readersIn = (given: Partial<Stand>, plan?: Partial<Plan>) => forecast(given, plan)?.toCome.filter((job) => job === 'read-plan').length
  const unwritten = { sessions: [{ ...next, specification: null }] }
  const cases: readonly (readonly [string, number, Partial<Stand>, Partial<Plan>?])[] = [
    ['nobody has read it', 1, {}],
    ['its reader is at work', 0, { helpers: [helper(reader, { state: 'running', report: null })] }],
    ['its reader has reported', 0, { helpers: [helper(reader)] }],
    ['its reader broke off', 1, { helpers: [helper(reader, { state: 'stopped', report: null })] }],
    ['a writer went out', 0, { helpers: [writer] }],
    ['a part landed', 0, {}, { items: [item('S1', { landed: 'abc' }), item('S2')] }],
    ['a plan session wrote it, and had it read there', 0, {}, { items: [document, item('S1'), item('S2')] }],
    ['it is not written', 0, {}, unwritten],
    ['nobody reads at simple before a part is built', 0, { session: { ...session, way: 'simple' } }],
  ]
  for (const [what, count, given, plan] of cases) expect([what, readersIn(given, plan)]).toEqual([what, count])
  // Every part waits for it.
  expect((forecast({})?.minutes ?? 0) - (forecast({}, unwritten)?.minutes ?? 0)).toBe(15)
})

test('in each state of the reading the line names one next step, and nobody begins before its points are settled', () => {
  const running = { helpers: [helper(reader, { state: 'running', report: null })], running: [reader] }
  const cut = helper(reader, { state: 'stopped', report: null })
  const again = `${reader}-2`
  const start = entry('L-1', 'dispatch', { trigger: 'reset', agent: reader })
  const question = entry('L-3', 'question', { agent: reader })
  const open: Partial<DueFacts> = { ...read, entries: [point('L-1')] }
  const forgotten: Partial<DueFacts> = {
    plan: { format: 1, sessions: [], items: [item('S1', { dropped: 'No.' }), item('S2', { paths: ['src/S1.ts'] }), item('S3')] },
    orders: [{ ...order('S1-BUILD'), item: 'S1', job: 'build', paths: ['src/S1.ts'] }],
  }
  const cases: readonly (readonly [string, Partial<DueFacts>, string | null])[] = [
    ['the reader is at work', running, null],
    ['it asks', { ...running, entries: [question] }, said(dueTexts.question('L-3', reader))],
    ['it has reported', { ...read, log: [] }, said(dueTexts.unjudged(reader, 1))],
    ['it found nothing', read, ready('S1', 'S2')],
    ['it found two things', { ...read, entries: [point('L-1'), point('L-2', { class: 'minor' })] }, said(texts.points(['L-1', 'L-2']))],
    ['one is asked', { ...read, entries: [point('L-1', { holder: 'person', askedAt: at })] }, ready('S1', 'S2')],
    ['one is given to a part, which it would keep from landing', { ...read, entries: [point('L-1', { item: 'S1' })] }, said(texts.points(['L-1']))],
    ['something beside its task is open', { ...read, entries: [point('L-1', { class: undefined })] }, ready('S1', 'S2')],
    ['a question of its report is open', { ...read, entries: [question] }, said(texts.points(['L-3']))],
    ['the same while the person is away, beside what it found', { ...read, isAway: true, entries: [point('L-1'), question] }, said(texts.points(['L-1', 'L-3']))],
    ['its question is with the person', { ...read, entries: [{ ...question, holder: 'person', askedAt: at }] }, ready('S1', 'S2')],
    // Whatever ends the wait for a reader, what one has found still holds.
    ['two parts became one while a point is open', { ...open, plan: planOf('S1') }, said(texts.points(['L-1']))],
    ['the same while its reader looks once more', { ...open, plan: planOf('S1'), running: [reader] }, null],
    ['the order of a second reader was taken back', { ...open, takenBack: [again] }, said(texts.points(['L-1']))],
    ["a change of the coordinator's own landed", { ...open, log: [judged('accepted'), landed] }, said(texts.points(['L-1']))],
    ['a writer went out by an override', { ...open, helpers: [helper(reader), writer] }, said(texts.points(['L-1']))],
    ['the plan grew after it', { ...read, plan: planOf('S1', 'S2', 'S3') }, ready('S1', 'S2', 'S3')],
    ['it broke off', { helpers: [cut] }, said(texts.brokeOff(reader))],
    // As after a restart, when no agent of the last run is left.
    ['its record says that it runs, and it does not', { ...running, running: [] }, said(texts.brokeOff(reader))],
    ['it was sent back', { ...read, log: [judged('sent-back')] }, said(texts.sentBack(reader))],
    ['it was sent back, and broke off in the round after', { log: [judged('sent-back')], helpers: [{ ...cut, rounds: 2 }] }, said(texts.brokeOff(reader))],
    ['another one is at work since', { log: [judged('sent-back')], helpers: [helper(reader), helper(again, { state: 'running' })], running: [again] }, null],
    ['another one broke off since', { log: [judged('sent-back')], helpers: [{ ...cut, name: again, dispatchedAt: late }, helper(reader)] }, said(texts.brokeOff(again))],
    ['it was left out', { takenBack: [reader] }, ready('S1', 'S2')],
    ['the person is away', { isAway: true }, said(texts.due)],
    ['the week holds it back', { isWeekHeld: true }, null],
    ['the week holds a start of it back', { isWeekHeld: true, entries: [start] }, null],
    ['the same once the week has begun anew', { entries: [start] }, said(dueTexts.entry('L-1', dueTexts.weekFree, 'Do L-1'))],
    ['the week holds, and its points are open', { ...read, isWeekHeld: true, entries: [point('L-1')] }, said(texts.points(['L-1']))],
    ['a record or an order cannot be read', { isShut: true }, null],
    ['the person stopped the work', { session: { ...session, stoppedAt: at } }, null],
    ['an order nobody started on holds a part back', { ...forgotten }, said(texts.due)],
    ['the same once it was read', { ...forgotten, ...read }, said(dueTexts.ready(['S3']), dueTexts.unsent('S1-BUILD', ['S2']))],
    // Whoever looks for savings goes out beside those who build.
    ['the plan is due to be read for savings too', { plan: planOf('S1', 'S2', 'S3', 'S4') }, said(texts.due)],
    ['the same once it was read', { ...read, plan: planOf('S1', 'S2', 'S3', 'S4') }, said(dueTexts.ready(['S1', 'S2', 'S3', 'S4']), savingsTexts.due)],
  ]
  for (const [what, facts, expected] of cases) expect([what, nameDue({ ...two, ...facts }, []).line]).toEqual([what, expected])

  // It is named once, and again where its order stands and nobody went out with it.
  const { told } = nameDue(two, [])
  expect(nameDue(two, told).line).toBeNull()
  expect(nameDue({ ...two, orders: [order(reader)] }, told).line).toBe(said(texts.due))
})

test('what waits for the week counts the reading, so that the work goes on after the reset', () => {
  const waiting = findWaiting({ ...two, entries: [entry('L-1', 'action', { trigger: 'landed:S9' })] })
  expect(waiting).toEqual({ entries: [], items: [], others: [texts.due] })
  expect(weekStopTexts.begun(waiting).split('\n').at(-1)).toBe(texts.due)
  expect(findWaiting({ ...two, session: { ...session, stoppedAt: at } }).others).toEqual([])
  // Its own question holds them back as what it found does.
  expect(findWaiting({ ...two, ...read, entries: [entry('L-3', 'question', { agent: reader })] }).others).toEqual([texts.points(['L-3'])])
})

test('plan-show writes the order of the reader with the answers given before it, and nobody begins until its report is settled or it is left out', async () => {
  const shop = `${data}/shop`
  const requirement = (number: number, statement: string, source: string) => ({
    ...{ id: `REQ-${String(number)}`, statement, source, proof: 'pnpm test', kind: 'test', session: 'shop-1' },
  })
  const ruling = (number: number, given: object) => ({
    ...{ number, at, session: 'shop-1', question: 'Which currency?', options: ['Euro', 'Pound'], recommended: 'Euro', answer: 'Pound' },
    ...{ reach: 'work', source: 'dialog', withdraws: null, sets: null, note: null, replaces: null },
    ...given,
  })
  const plan = {
    ...{ format: 1, sessions: [] },
    requirements: [requirement(1, 'A sale is added up.', 'sentence 1, ruling 2'), requirement(2, 'A refund is taken off.', 'sentence 2')],
    items: ['S1', 'S2'].map((id, index) => item(id, { requirements: [`REQ-${String(index + 1)}`], after: index === 0 ? [] : ['S1'], tier: false, face: false, flows: [], premises: index === 0 ? [] : [{ claim: 'Each sale stands on a row of its own.', source: 'sales.csv' }] })),
  }
  const checklist = (name: string) => ({ [`/plugin/checklists/${name}.md`]: `---\napplies: always\nperspective: [plan]\n---\n\n# ${name}\n\n1. Is it so?\n` })
  const engine = makeCaller({
    files: {
      ...worked(me, { way: 'thorough' }).files,
      ...{ ...checklist('conformance'), ...checklist('words') },
      [`${shop}/request.md`]: '1. Add up each sale.\n2. Take off each ```refund```.\n',
      [`${shop}/rulings.jsonl`]: `${[ruling(1, { answer: 'Euro' }), ruling(2, { replaces: 1, note: 'Pence too,\nplease.' })].map((one) => JSON.stringify(one)).join('\n')}\n`,
      [`${shop}/plan.json`]: JSON.stringify(plan),
    },
  })
  engine.state.set('heldWork', 'shop')
  const $ = { ...engine.$, plugin: { name: 'orchestra', root: '/plugin' }, agent: { list: () => Promise.resolve([]) } } as unknown as EngineInterface
  const call = (operation: string, input: JsonObject = {}) => answerCall($, makeRegistry($), callOf(operation, 'coordinator', input), run)
  /** The line at this turn's end, as if none had been told before. */
  const end = async (): Promise<string | null> => {
    const scope = await makeScope($, run)
    const live = await findLiveSession($, scope)
    if (live === null) throw new Error('no live session')
    engine.state.set('toldDue', [])
    return (await dueLine($, scope, live)).line
  }
  /** Whether a turn's end, `plan-show`, `begin` and what waits for the week name this step, and no item that can begin. */
  const isNamedByAll = async (sentence: string): Promise<void> => {
    const scope = await makeScope($, run)
    const live = await findLiveSession($, scope)
    if (live === null) throw new Error('no live session')
    expect(await end()).toBe(said(sentence))
    expect(await readWaiting($, scope, live)).toEqual({ entries: [], items: [], others: [sentence] })
    expect((await call('plan-show')).text).toContain(`\n\n${sentence}`)
    const { text } = await call('begin')
    expect([text.split(sentence).length, text.includes(startViewTexts.noneReady)]).toEqual([2, false])
  }
  const written = new Map(engine.files)

  expect(await end()).toBe(said(texts.due))
  const given = await call('plan-show')
  expect(given.exitCode).toBe(0)
  expect(given.text).toContain(`\n\n${texts.goesOut}\n\n`)
  expect(given.text).toContain(`"name": "${reader}"`)
  const text = engine.files.get(`${shop}/briefs/${reader}.md`) ?? ''
  expect(text).toContain('## Checklists\n\n- `/plugin/checklists/conformance.md`\n- `/plugin/checklists/words.md`\n\n')
  expect(text.slice(text.indexOf("## The person's words"), text.indexOf('\n\n## How you work'))).toBe(`## The person's words

As \`${shop}/request.md\` holds them.

\`\`\`\`
1. Add up each sale.
2. Take off each \`\`\`refund\`\`\`.
\`\`\`\`

## What they decided since

- Ruling 2, asked "Which currency?": Pound · their note: "Pence too,\\nplease."

## The parts and their requirements

As they stood when this order was written. \`${shop}/plan.json\` holds the plan as it stands now. You read these lines and give no verdict on them.

### S1 · S1

- Writes \`src/S1.ts\`
- REQ-1 · A sale is added up. · source: sentence 1, ruling 2 · proof: test: pnpm test

### S2 · S2

- Writes \`src/S2.ts\`
- Waits for S1, with no shared file
- REQ-2 · A refund is taken off. · source: sentence 2 · proof: test: pnpm test
- Premise: Each sale stands on a row of its own. · source: sales.csv`)
  // Passed over, or lost with a compaction, the call is given again.
  expect((await call('plan-show')).text).toContain(`\n\n${texts.waits}\n\n`)

  // Its report leaves three points: one is put right in the plan, one it asks is answered there, and one only the person can decide.
  for (const [path, held] of Object.entries(
    agentFiles('a1', reader, { state: 'reported', type: 'orchestra:reviewer', job: 'read-plan', item: 'shop-1-REQUIREMENTS', tree: null, branch: null }),
  ))
    engine.files.set(path, held)
  const finding = (title: string) => ({
    ...{ title, class: 'important', place: { path: 'plan.json', symbol: 'REQ-2' }, harm: 'It guesses.', likelihood: 'high', repair: 'Say it.', proof: 'REQ-2' },
  })
  const lists = { done: [], requirements: [], questions: [], notVerified: [], wrongInBrief: [], besides: [] }
  const report = { name: reader, round: 1, at, status: 'done', summary: 'Three.', ...lists, findings: [finding('No rounding'), finding('Whose money?')], questions: ['Is there a drawer?'] }
  engine.files.set(`${shop}/reports/${reader}.1.json`, JSON.stringify(report))
  expect(await end()).toBe(said(dueTexts.unjudged(reader, 1)))
  expect((await call('judge', { agent: reader, verdict: 'accepted' })).exitCode).toBe(0)
  const found = engine.files.get(`${shop}/ledger/0001.jsonl`) ?? ''
  await isNamedByAll(texts.points(['L-1', 'L-2', 'L-3']))
  await call('settle', { close: ['L-1', 'L-2'].map((id) => ({ id, how: 'moot', evidence: 'REQ-2 says it now' })) })
  await isNamedByAll(texts.points(['L-3']))
  engine.files.set(`${shop}/ledger/0001.jsonl`, found)
  const settled = await call('settle', {
    close: ['L-1', 'L-3'].map((id) => ({ id, how: 'moot', evidence: 'REQ-2 says it now' })),
    ask: [{ id: 'L-2', text: 'Whose money is it?', options: ['Theirs', 'Ours'], recommended: 'Theirs' }],
  })
  expect([settled.exitCode, settled.text]).toEqual([0, settled.text])
  expect(await end()).toBe(said(dueTexts.ready(['S1']), dueTexts.unasked(1)))
  expect((await call('plan-show')).text).not.toContain('"name"')

  // Where it is not worth it, its order is taken back, which no later call writes again.
  engine.files.clear()
  for (const [path, held] of written) engine.files.set(path, held)
  await call('plan-show')
  expect((await call('discard', { agent: reader, reason: 'The person settled each line today.' })).exitCode).toBe(0)
  expect(await end()).toBe(ready('S1'))
  expect((await call('plan-show')).text).not.toContain('"name"')

  // What is missing in the plan is added first, since the reader would name it again.
  engine.files.clear()
  for (const [path, held] of written) engine.files.set(path, held)
  engine.files.set(`${shop}/request.md`, '1. Add up each sale.\n2. Take off each refund.\n3. Print it.\n')
  expect((await call('plan-show')).text).toContain(`\n\n${texts.gapsFirst} ${texts.goesOut}\n\n`)
})

test('a part waits for the answer to what the reader found of its own requirement, and no other part does', { timeoutMs: loadLimit }, async () => {
  const requirement = (number: number) => ({ id: `REQ-${String(number)}`, statement: `It does ${String(number)}.`, source: `sentence ${String(number)}`, proof: 'pnpm test', kind: 'test' as const, session: 'shop-1' })
  const all = [1, 2, 3]
  /** The work with three parts, whose reader found this and whom the person is asked about it. */
  const askedAbout = async (symbol: string) => {
    const made = await reviewed({
      session: { way: 'thorough' },
      plan: { requirements: all.map(requirement), items: all.map((number) => item(`S${String(number)}`, { requirements: [`REQ-${String(number)}`], tier: false, face: false, flows: [] })) },
      files: { '/plugin/checklists/logic.md': '---\napplies: always\nperspective: [code]\n---\n\n1. Is it so?\n' },
    })
    made.state.set('heldWork', 'shop')
    /** Nobody gets an order of this kind for this reason. */
    const isHeld = async (reason: string, ...jobs: readonly string[]): Promise<void> => {
      for (const job of jobs) {
        const { exitCode, text } = await made.call('brief', { item: 'S1', job, ...(job === 'fix' ? { findings: ['L-1'] } : {}) })
        expect([job, exitCode, text]).toEqual([job, 1, expect.stringContaining(reason)])
      }
    }
    await isHeld(texts.due, 'build')
    // To mend what a reader of the whole found waits for no reader of the requirements, but only for the finding.
    await isHeld(briefCallTexts.notGiven(['L-1'], 'S1'), 'fix')
    const files = agentFiles('a1', reader, { state: 'reported', type: 'orchestra:reviewer', job: 'read-plan', item: 'shop-1-REQUIREMENTS', tree: null, branch: null })
    for (const [path, held] of Object.entries(files)) made.files.set(path, held)
    const lists = { done: [], requirements: [], questions: [], notVerified: [], wrongInBrief: [], besides: [] }
    const found = { title: 'Two readings', class: 'important', place: { path: 'plan.json', symbol }, harm: 'It guesses, also in REQ-1.', likelihood: 'high', repair: 'Say it.', proof: 'REQ-3 says so too.' }
    made.write(`reports/${reader}.1.json`, { name: reader, round: 1, at, status: 'done', summary: 'One.', ...lists, findings: [found] })
    await isHeld(texts.notOver, 'build')
    expect((await made.call('judge', { agent: reader, verdict: 'accepted' })).exitCode).toBe(0)
    await isHeld(texts.points(['L-1']), 'build', 'fix')
    const question = { text: 'Which of the two?', options: ['This', 'That'], recommended: 'This' }
    expect((await made.call('settle', { ask: [{ id: 'L-1', ...question }] })).exitCode).toBe(0)
    /** The items called ready as a turn ends, and those `brief` writes an order for, each of which goes again. */
    const canBegin = async () => {
      const live = await findLiveSession(made.$, made.scope)
      if (live === null) throw new Error('no live session')
      made.state.set('toldDue', [])
      const { line } = await dueLine(made.$, made.scope, live)
      const before = new Map(made.files)
      const refused: string[] = []
      for (const { id } of all.map((number) => ({ id: `S${String(number)}` }))) {
        const { exitCode, text } = await made.call('brief', { item: id, job: 'build' })
        if (exitCode !== 0) refused.push(text)
        made.files.clear()
        for (const [path, held] of before) made.files.set(path, held)
      }
      return { line, refused }
    }
    const answer = async (): Promise<void> => {
      const e = { tool: 'AskUserQuestion', questions: [{ question: question.text, options: question.options.map((label) => ({ label })) }] }
      const goOn = () => Promise.resolve({ result: { answers: { [question.text]: 'That' } } } as unknown as ToolCallResult)
      made.state.set('toldDue', ['S1', 'S2', 'S3'].map((id) => `ask shop ready ${id}`))
      const { deny } = await answerAsk(made.$, e as unknown as ToolCallInput, { ...run, goOn }, { plugin: 'engine' })
      expect(deny).toBeUndefined()
    }
    return { ...made, canBegin, answer }
  }

  const second = await askedAbout('REQ-2, its proof')
  const held = { line: said(dueTexts.ready(['S1', 'S3']), dueTexts.unasked(1)), refused: [expect.stringContaining(texts.notAnswered('S2', ['L-1']))] }
  expect(await second.canBegin()).toEqual(held)
  // As over a night in which they are away, when no question is put to them.
  const work = second.files.get(`${data}/shop/work.json`) ?? ''
  second.files.set(`${data}/shop/work.json`, JSON.stringify({ ...(JSON.parse(work) as object), away: { since: at } }))
  expect(await second.canBegin()).toEqual({ ...held, line: ready('S1', 'S3') })
  second.files.set(`${data}/shop/work.json`, work)
  await second.answer()
  expect(await second.canBegin()).toEqual({ line: ready('S1', 'S2', 'S3'), refused: [] })

  // A range names what lies between its ends too.
  for (const range of ['REQ-1 to REQ-3', 'REQ-1–3']) {
    const { line, refused } = await (await askedAbout(range)).canBegin()
    expect([range, line, refused.length]).toEqual([range, said(dueTexts.unasked(1)), 3])
  }

  const none = await askedAbout('the whole of it')
  expect(await none.canBegin()).toEqual({ line: said(dueTexts.ready(['S1', 'S2', 'S3']), dueTexts.unasked(1)), refused: [] })
})

test('what was found of the requirements before anybody built keeps no session open, and what was found of a part does', async () => {
  const isUnasked = { kind: 'question', holder: 'person' }
  const isAsked = { ...isUnasked, askedAt: at }
  const cases: readonly (readonly [string, string, Partial<LedgerEntry>, boolean])[] = [
    ['asked, of the requirements', reader, isAsked, false],
    ['asked, of the requirements of a session before', 'shop-0-REQUIREMENTS-READ-PLAN-2', isAsked, false],
    // Only the person can decide it, and they have not seen it.
    ['still to be put to them, of the requirements', reader, isUnasked, true],
    ['asked, of a part', 'S1-REVIEW-CODE', isAsked, true],
    ['left open, of the requirements', reader, {}, false],
    ['left open, of a part', 'S1-REVIEW-CODE', {}, true],
    ['met beside, of the requirements', reader, { class: undefined }, false],
    ['met beside, of a part', 'S1-REVIEW-CODE', { class: undefined }, true],
  ]
  for (const [what, from, given, isNamed] of cases) {
    const made = await reviewed()
    await made.find('L-1', from, { item: undefined, ...given })
    const own = { operations: [endWork(made.$, reviewParts(made.$))] }
    const { text: answer } = await answerCall(made.$, own, callOf('end', 'coordinator'), run)
    expect([what, answer.includes('L-1')]).toEqual([what, isNamed])
  }
})
