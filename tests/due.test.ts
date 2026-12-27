// What the text at a turn's end names. That it is submitted, and after which turns, stands in tests/turn.test.ts.
import type { EngineInterface, ToolCallInput, ToolCallResult } from 'claude-code'
import { expect, test } from 'claude-code/testing'
import type { Gap } from '../mod/core/covered.ts'
import { type DueFacts, findWaiting, type LandingStand, nameDue } from '../mod/core/due.ts'
import { keyOf } from '../mod/core/paths.ts'
import type {
  Helper,
  LedgerEntry,
  LogLine,
  Plan,
  PlannedItem,
  PlannedRequirement,
} from '../mod/core/records.ts'
import { timeAt } from '../mod/core/time.ts'
import type { JsonObject } from '../mod/core/types.ts'
import { dueLine } from '../mod/events/due.ts'
import { answerAsk } from '../mod/events/questions.ts'
import { makeScope } from '../mod/events/session.ts'
import { weekLine } from '../mod/events/week-stop.ts'
import { findLiveSession } from '../mod/io/holder.ts'
import { closeFixed } from '../mod/io/ledger.ts'
import { logLine } from '../mod/io/log.ts'
import { answerCall } from '../mod/ops/do.ts'
import { makeRegistry } from '../mod/ops/registry.ts'
import { coveredTexts } from '../mod/text/covered.ts'
import { dialogTexts } from '../mod/text/dialog.ts'
import { holdTexts } from '../mod/text/dispatch.ts'
import { dueTexts } from '../mod/text/due.ts'
import { savingsTexts, wasteTexts } from '../mod/text/savings.ts'
import { agentFiles, callOf, cutAt, data, inProject, makeCaller, me, recorded, run, worked } from './caller.ts'
import { reviewed } from './reviewed.ts'

const [session] = recorded.sessions
if (session === undefined) throw new Error('no session')
const early = '2026-01-02T03:00:00+00:00'
const at = '2026-01-02T04:00:00+00:00'
const late = '2026-01-02T05:00:00+00:00'

const item = (id: string, given: Partial<PlannedItem> = {}): PlannedItem => ({
  ...{ id, title: id, paths: [`src/${id}.ts`], requirements: [], premises: [] },
  ...given,
})
const helper = (name: string, given: Partial<Helper> = {}): Helper => ({
  ...{ name, session: 'shop-1', state: 'reported', report: null, type: 'orchestra:writer', rounds: 1 },
  ...{ item: name.split('-')[0] ?? '', dispatchedAt: early },
  ...given,
})
const entry = (id: string, kind: string, given: Partial<LedgerEntry> = {}): LedgerEntry => ({
  ...{ id, at, kind, text: `Do ${id}`, holder: 'coordinator' },
  ...given,
})
const line = (kind: string, given: object): LogLine => ({
  ...{ at, kind, session: 'shop-1', conversation: me },
  ...given,
})
const judged = (agent: string, verdict: 'accepted' | 'sent-back', round = 1): LogLine =>
  line('judged', { agent, round, verdict, reason: null })
const order = (name: string, succeeds: string | null = null, given: Partial<DueFacts['orders'][number]> = {}): DueFacts['orders'][number] => ({
  ...{ name, item: name.split('-')[0] ?? '', succeeds, checklists: [], job: 'build', paths: [] },
  ...given,
})
const planOf = (...items: PlannedItem[]): DueFacts['plan'] => ({ format: 1, sessions: [], items })

const nothing: DueFacts = {
  work: { name: 'shop', kind: 'build', sessions: [session] },
  ...{ session, isWeekHeld: false, isAway: false, plan: null, helpers: [], running: [], filed: [] },
  ...{ unlanded: [], entries: [], log: [], orders: [], takenBack: [], asked: [], isShut: false },
}
const nameIn = (facts: Partial<DueFacts>, told: readonly string[] = []) => nameDue({ ...nothing, ...facts }, told)
const said = (sentences: readonly string[]): string | null =>
  sentences.length === 0 ? null : [dueTexts.opening, ...sentences].join(' ')

test('the line names each thing that is due in one order, and what is held back is silent', () => {
  const lands = helper('S5-BUILD')
  // It ended without the call, so the program filed its last text, in a session whose reports `judge` takes no more.
  const older = helper('S7-OLDER', { state: 'ended', session: 'shop-0' })
  const full: Partial<DueFacts> = {
    plan: planOf(
      ...[item('S1', { landed: '0a1b2c3' }), item('S2', { dropped: 'Nobody\nneeds it.' }), item('S3')],
      ...[item('S4', { after: ['S1'] }), item('S5'), item('S6'), item('S7')],
    ),
    // Nobody judges who checked a work without a plan.
    helpers: [helper('S7-BUILD', { rounds: 2 }), older, lands, helper('S6-BUILD'), helper('CHECK', { job: 'check' })],
    filed: ['CHECK.1.json', 'S7-BUILD.2.json', 'S7-OLDER.1.json', 'S5-BUILD.1.json', 'S6-BUILD.1.json'],
    unlanded: [lands],
    log: [judged('S7-BUILD', 'sent-back'), judged('S5-BUILD', 'accepted'), judged('S6-BUILD', 'sent-back')],
    entries: [
      entry('L-1', 'action', { trigger: 'landed:S1' }),
      entry('L-2', 'action', { trigger: 'landed:S2' }),
      entry('L-3', 'action', { trigger: 'reported:S7-BUILD' }),
      entry('L-4', 'action', { trigger: 'reported:S7-OLDER' }),
      entry('L-5', 'dispatch', { trigger: 'reset', agent: 'S9-BUILD' }),
      entry('L-6', 'question', { agent: 'S6-BUILD' }),
      ...['L-7', 'L-8', 'L-9', 'L-10', 'L-11'].map((id) => entry(id, 'question', { holder: 'person' })),
      // Put to the person already.
      entry('L-12', 'question', { holder: 'person', askedAt: at }),
      // Of no trigger, and of ones that have not come.
      entry('L-13', 'action'),
      entry('L-14', 'dispatch', { trigger: 'go-on', agent: 'S9-FIX' }),
      entry('L-15', 'action', { trigger: 'landed:S3' }),
      entry('L-16', 'action', { trigger: 'reported:S9-BUILD' }),
      entry('L-17', 'message', { trigger: 'landed:S1', agent: 'S1' }),
    ],
  }
  const report = dueTexts.unjudged('S7-BUILD', 2)
  const actions = [
    dueTexts.entry('L-1', dueTexts.landed('S1'), 'Do L-1'),
    dueTexts.entry('L-2', dueTexts.dropped('S2', '"Nobody\\nneeds it."'), 'Do L-2'),
    dueTexts.entry('L-3', dueTexts.reported('S7-BUILD'), 'Do L-3'),
    dueTexts.entry('L-4', dueTexts.unreported('S7-OLDER'), 'Do L-4'),
  ]
  const starts = [
    dueTexts.entry('L-5', dueTexts.weekFree, 'Do L-5'),
    dueTexts.entry('L-14', dueTexts.wentOn, 'Do L-14'),
  ]
  const ready = dueTexts.ready(['S3', 'S4'])
  const judgements = [dueTexts.accepted('S5', 'S5-BUILD'), dueTexts.sentBack('S6', 'S6-BUILD')]
  const question = dueTexts.question('L-6', 'S6-BUILD', true)
  const all = [report, ...actions, ...starts, ready, ...judgements, question, dueTexts.unasked(5), savingsTexts.due]
  const states: readonly (readonly [string, Partial<DueFacts>, readonly string[]])[] = [
    ['nothing', nothing, []],
    ['everything', full, all],
    ['the stop stands', { ...full, session: { ...session, stoppedAt: at } }, [report, question]],
    [
      'the week holds',
      { ...full, isWeekHeld: true },
      [report, ...actions, ...judgements, question, dueTexts.unasked(5)],
    ],
    ['the person is away', { ...full, isAway: true }, all.filter((one) => one !== dueTexts.unasked(5))],
    [
      'an agent that asked still runs',
      { entries: [entry('L-6', 'question', { agent: 'S6-BUILD' })], helpers: [helper('S6-BUILD')], running: ['S6-BUILD'] },
      [dueTexts.question('L-6', 'S6-BUILD')],
    ],
    ['git cannot say what is left', { ...full, unlanded: null }, all.filter((one) => one !== ready && one !== judgements[0])],
  ]
  for (const [what, facts, sentences] of states) expect([what, nameIn(facts).line]).toEqual([what, said(sentences)])
})

test('a work without a plan that lies still while the person is away is taken up again, once for each time they leave', () => {
  const left = line('away', { isOn: true })
  const facts: Partial<DueFacts> = { isAway: true, log: [left] }
  const first = nameIn(facts)
  expect(first.line).toBe(said([dueTexts.alone]))
  expect(nameIn(facts, first.told).line).toBeNull()
  expect(nameIn({ ...facts, log: [left, left] }, first.told).line).toBe(first.line)
  const silent: readonly (readonly [string, Partial<DueFacts>])[] = [
    ['they are here', { isAway: false }],
    ['an agent runs', { running: ['CHECK'] }],
    ['it has ended', { session: { ...session, end: at } }],
    ['the stop stands', { session: { ...session, stoppedAt: at } }],
    ['the week holds', { isWeekHeld: true }],
  ]
  for (const [what, given] of silent) expect([what, nameIn({ ...facts, ...given }).line]).toEqual([what, null])
})

test('a part that Claude may build itself is taken up again each time the person leaves, and not where an agent is at work', () => {
  const left = line('away', { isOn: true })
  const facts: Partial<DueFacts> = { isAway: true, log: [left], plan: planOf(item('S1'), item('S2')), session: { ...session, way: 'quick' } }
  const first = nameIn(facts)
  expect(first.line).toBe(said([dueTexts.ready(['S1', 'S2'])]))
  expect(nameIn(facts, first.told).line).toBeNull()
  const again: Partial<DueFacts> = { ...facts, log: [left, left] }
  expect(nameIn(again, first.told).line).toBe(said([dueTexts.alone]))
  const builder = helper('S1-BUILD', { state: 'running' })
  const atWork = { ...again, helpers: [builder], unlanded: [builder], running: ['S1-BUILD'] }
  expect(nameIn(atWork, first.told).line).toBeNull()
})

test('a work whose parts have all landed is taken to its end each time the person leaves', () => {
  const left = line('away', { isOn: true })
  const built: Partial<DueFacts> = { isAway: true, log: [left], plan: planOf(item('S1', { landed: '0a1b2c3' }), item('S2', { dropped: 'no need' })), session: { ...session, way: 'quick' } }
  const first = nameIn(built)
  expect(first.line).toBe(said([dueTexts.alone]))
  expect(nameIn(built, first.told).line).toBeNull()
  expect(nameIn({ ...built, log: [left, left] }, first.told).line).toBe(said([dueTexts.alone]))
  expect(nameIn({ ...built, isAway: false }).line).toBeNull()
  const waits = item('S3', { after: ['S4'] })
  expect(nameIn({ ...built, plan: planOf(item('S1', { landed: '0a1b2c3' }), waits, item('S4', { after: ['S3'] })) }).line).toBeNull()
})

test('a dispatch that waits for a free place keeps every item back, and is named where no agent is left to end', () => {
  const waits = entry('L-1', 'dispatch', { trigger: 'slot', agent: 'S9-BUILD' })
  const facts = { plan: planOf(item('S1')), entries: [waits] }
  const free = said([dueTexts.entry('L-1', dueTexts.slotFree, 'Do L-1')])
  expect(nameIn(facts).line).toBe(free)
  expect(nameIn({ ...facts, running: ['S2-BUILD'] }).line).toBeNull()
  // Silent while the week holds, it is not told, so it is named once the week lets new agents start.
  const held = nameIn({ ...facts, isWeekHeld: true })
  expect(held).toEqual({ line: null, told: [], closes: [], savings: null, waste: [{ sign: 'firstLook', job: null, parts: 1, sentence: null }] })
  expect(nameIn(facts, held.told).line).toBe(free)
})

/** A plan whose item S1 is to meet a requirement for each of these. */
const holding = (...given: readonly Partial<PlannedRequirement>[]): DueFacts['plan'] => {
  const requirements = given.map((one, index) => ({
    ...{ id: `REQ-${String(index + 1)}`, statement: 'It adds up.', source: 'sentence 1', proof: 'A test', kind: 'command' as const, ...one },
  }))
  return { format: 1, sessions: [], requirements, items: [item('S1', { requirements: requirements.map(({ id }) => id) })] }
}

test('an item is no ready work while its dispatch waits, once nothing of it is left, or once an agent had one that never lands', () => {
  const bare = planOf(item('S1', { paths: [] }))
  const own: Partial<PlannedRequirement> = { carried: { holder: 'person', ruling: 1 } }
  const shown = (landing: string | null): PlannedRequirement['evidence'] => [
    { at, kind: 'command', what: 'npm test', result: '0', commit: null, landing },
  ]
  const left: readonly Partial<PlannedRequirement>[] = [
    { dropped: { ruling: 1 } },
    { notBuilt: 'AM-1' },
    own,
    { carried: { holder: 'shop-2', ruling: null } },
  ]
  const review = { name: 'shop', kind: 'review' as const, sessions: [session] }
  const afterAnother = { name: 'shop', kind: 'build' as const, sessions: [{ ...session, name: 'shop-0' }, session] }
  const reader = helper('S1-REVIEW-CODE', { type: 'orchestra:reviewer' })
  const states: readonly (readonly [string, Partial<DueFacts>, boolean])[] = [
    ['no paths, and no order', { plan: bare }, true],
    ['no paths, and an order that never went out', { plan: bare, orders: [order('S1-REVIEW-CODE')] }, true],
    ['no paths, and an agent', { plan: bare, helpers: [reader] }, false],
    ['an order alone', { plan: planOf(item('S1')), orders: [order('S1-BUILD')] }, true],
    [
      'an order whose dispatch waits',
      {
        plan: planOf(item('S1')),
        orders: [order('S1-BUILD')],
        entries: [entry('L-1', 'dispatch', { trigger: 'landed:S9-FIX', agent: 'S1-BUILD' })],
      },
      false,
    ],
    [
      'an order whose agent a message waits for',
      {
        plan: planOf(item('S1')),
        orders: [order('S1-BUILD')],
        entries: [entry('L-1', 'message', { trigger: 'landed:S9-FIX', agent: 'S1-BUILD' })],
      },
      false,
    ],
    [
      'a claimed path',
      { plan: planOf(item('S1')), entries: [entry('L-1', 'claim', { text: 'src/S1.ts', holder: 'S2-BUILD' })] },
      false,
    ],
    // `brief` compares the orders, long before a first write claims a path.
    ...([
      ['one of its paths', { paths: ['docs/till.md', 'src/S1.ts'] }, {}, false],
      ['a folder above one', { paths: ['src'] }, {}, false],
      ['a file below one', { paths: ['src/S1.ts/part.ts'] }, {}, false],
      ['one of its paths, and never went out', { paths: ['src/S1.ts'] }, { helpers: [], unlanded: [] }, false],
      ['one of its paths, and has landed', { paths: ['src/S1.ts'] }, { unlanded: [] }, true],
      ['other paths', { paths: ['src/S2.ts'] }, {}, true],
      ['one of its paths, and only reads', { job: 'review-code', paths: ['src/S1.ts'] }, {}, true],
    ] as const).map(([what, given, more, isReady]): readonly [string, Partial<DueFacts>, boolean] => [
      `another's order holds ${what}`,
      { plan: planOf(item('S1')), helpers: [helper('S2-BUILD')], unlanded: [helper('S2-BUILD')], orders: [order('S2-BUILD', null, given)], ...more },
      isReady,
    ]),
    ['each of its requirements left out', { plan: holding(...left) }, false],
    ['one still to be built', { plan: holding(...left, {}) }, true],
    // A session that has begun owes what was carried to it.
    ['carried to this session', { plan: holding({ carried: { holder: 'shop-1', ruling: null } }) }, true],
    ['each of its requirements of another session', { plan: holding({ session: 'shop-2' }, { session: 'shop-3' }) }, false],
    ['one of them of this session', { plan: holding({ session: 'shop-2' }, { session: 'shop-1' }) }, true],
    ['one of them of no session', { plan: holding({ session: 'shop-2' }, {}) }, true],
    // An undo or an amendment opened it again, and no other session comes back to it.
    ['one of a session that has ended', { work: afterAnother, plan: holding({ session: 'shop-0' }) }, true],
    // Nothing lands for an item without paths, so what was shown there names no landing.
    ['one of a session that has ended, shown to hold', { work: afterAnother, plan: holding({ session: 'shop-0', evidence: shown(null) }) }, false],
    ['one whose landing was undone', { work: afterAnother, plan: holding({ session: 'shop-0', evidence: shown('0a1b2c3') }) }, true],
    ["the person's own steps, and the rest shown to hold", { plan: holding(own, own, { evidence: shown(null) }) }, false],
    // The evidence is a command's.
    ['one shown by another kind than the plan names', { plan: holding({ kind: 'driven', evidence: shown(null) }) }, true],
    ['one shown by the kind the plan names', { plan: holding({ kind: 'command', evidence: shown(null) }) }, false],
    ["the person's own step, and a part for an agent", { plan: holding(own, {}) }, true],
    // What a review showed says nothing of the item that repairs what it found, and holds of what stood before its parts.
    ['one shown without a landing, where something has to land', { session: { ...session, branch: 'shop-1' }, plan: holding({ evidence: shown(null) }) }, true],
    ...([['before the parts that were read', true], ['behind them', false]] as const).map(([where, isBefore]): readonly [string, Partial<DueFacts>, boolean] => {
      const shownPlan = holding({ evidence: shown(null) })
      const part = item('S2', { stage: 'slice', paths: ['src/S1.ts/till.ts'] })
      const items = isBefore ? [...(shownPlan?.items ?? []), part] : [part, ...(shownPlan?.items ?? [])]
      return [`one shown without a landing, ${where}`, { session: { ...session, branch: 'shop-1' }, plan: shownPlan === null ? null : { ...shownPlan, items } }, !isBefore]
    }),
    ['a review, and no order', { work: review, plan: planOf(item('S1')) }, true],
    ['a review, and an agent', { work: review, plan: planOf(item('S1')), helpers: [reader] }, false],
    ["the work's record cannot be read", { work: null, plan: planOf(item('S1')) }, false],
  ]
  for (const [what, facts, isReady] of states) {
    expect([what, nameIn(facts).line]).toEqual([what, said(isReady ? [dueTexts.ready(['S1'])] : [])])
  }
})

test('what waits for a study is named once its report is accepted, and no sooner where something of the studied part is still to land', () => {
  const study = helper('S1-RESEARCH', { type: 'orchestra:runner', job: 'research' })
  const waiting = item('S2', { after: ['S1'] })
  const action = entry('L-1', 'action', { trigger: 'landed:S1' })
  const facts = (studied: Partial<PlannedItem>, verdict: 'accepted' | 'sent-back'): Partial<DueFacts> => ({
    session: { ...session, way: 'simple' },
    ...{ plan: planOf(item('S1', studied), waiting), helpers: [study], entries: [action], log: [judged(study.name, verdict)] },
  })
  const named = [dueTexts.entry('L-1', dueTexts.studied('S1'), 'Do L-1'), dueTexts.ready(['S2'])]
  expect(nameIn(facts({ paths: [] }, 'accepted')).line).toBe(said(named))
  expect(nameIn(facts({}, 'accepted')).line).toBe(null)
  expect(nameIn(facts({ paths: [] }, 'sent-back')).line).toBe(said([dueTexts.sentBack('S1', study.name)]))
})

test('what stands behind an item that is over though nothing of it lands can begin', () => {
  const [first, second] = [item('S1', { requirements: ['REQ-1'] }), item('S2', { after: ['S1'] })]
  const shown = { at, what: 'ls', result: '0', commit: null, landing: null } as const
  const withOne = (given: Partial<PlannedRequirement>, part: Partial<PlannedItem> = {}, sessions: Plan['sessions'] = []): Partial<DueFacts> => ({
    plan: { format: 1, sessions, items: [{ ...first, ...part }, second], requirements: [{ id: 'REQ-1', statement: 'It adds up.', source: 'sentence 1', proof: 'ls', kind: 'command', ...given }] },
  })
  const evidence = [{ ...shown, kind: 'command' as const }]
  const next = { name: 'shop-2', number: 2, state: 'planned', specification: null, preconditions: [] } as const
  // The level asks for no reading of the requirements, which would come first.
  const [normal, bare] = [{ ...session, way: 'simple' as const, branch: 'shop-1' }, { ...session, way: 'simple' as const, branch: null }]
  const cases: readonly (readonly [string, Partial<DueFacts>, string | null])[] = [
    ['shown to hold in a session without a branch', { ...withOne({ evidence }), session: bare }, 'S2'],
    ['shown to hold where it changes no file', { ...withOne({ evidence }, { paths: [] }), session: normal }, 'S2'],
    ['all of it given up', { ...withOne({ dropped: { ruling: 1 } }), session: normal }, 'S2'],
    ['all of it passed on to the person', { ...withOne({ carried: { holder: 'person', ruling: 1 } }), session: normal }, 'S2'],
    ['all of it passed on to a later session, which builds it first', { ...withOne({ carried: { holder: 'shop-2', ruling: 1 } }, {}, [next]), session: normal }, null],
    ['drafts the person approved', { ...withOne({ kind: 'look', evidence: [{ ...shown, kind: 'look', what: 'ruling 1' }] }, { paths: ['/data/shop/design/look'] }), session: normal }, 'S2'],
    ['shown to hold before it lands', { ...withOne({ evidence }), session: normal, helpers: [helper('S1-BUILD')], unlanded: [helper('S1-BUILD')] }, null],
  ]
  // An action that waits for the item comes due with it.
  const entries = [entry('L-1', 'action', { trigger: 'landed:S1' })]
  const come = dueTexts.entry('L-1', dueTexts.done('S1'), 'Do L-1')
  for (const [name, facts, ready] of cases) {
    expect([name, nameIn({ ...facts, entries }).line]).toEqual([name, ready === null ? null : said([come, dueTexts.ready([ready])])])
  }
})

test('drafts whose approval the person took back hold up what stands behind them again', async () => {
  const shop = `${data}/shop`
  const ruling = (number: number, given: object = {}) => ({
    ...{ number, at, session: 'shop-1', question: null, options: [], recommended: null, answer: 'Fits.', reach: 'question', source: 'chat' },
    ...{ withdraws: null, sets: null, note: null, replaces: null, ...given },
  })
  const evidence = [{ at, kind: 'look', what: 'ruling 1', result: 'Fits.', commit: null, landing: null }]
  const requirement = { id: 'REQ-1', statement: 'Two looks.', source: 'sentence 1', proof: 'A look.', kind: 'look', evidence }
  const drafts = item('S1', { paths: [`${shop}/design/look`], requirements: ['REQ-1'] })
  const { files = {} } = worked(me, { way: 'simple', branch: 'shop-1' })
  const endWith = async (rulings: string): Promise<string | null> => {
    const folder = inProject(makeCaller({ files: { ...files, ...agentFiles('a1', 'S1-BUILD', { state: 'reported', report: 'a.md', tree: null, branch: null }), [`${shop}/log/0001.jsonl`]: `${JSON.stringify(judged('S1-BUILD', 'accepted'))}\n`, [`${shop}/rulings.jsonl`]: rulings, [`${shop}/plan.json`]: JSON.stringify({ format: 1, sessions: [], items: [drafts, item('S2', { after: ['S1'] })], requirements: [requirement] }) } }))
    folder.made.run('/shop', ['switch', '-c', 'shop-1'])
    const $ = { ...folder.$, plugin: { root: '/plugin' }, agent: { list: () => Promise.resolve([]) } } as unknown as EngineInterface
    const scope = await makeScope($, run)
    const live = await findLiveSession($, scope)
    if (live === null) throw new Error('no live session')
    return (await dueLine($, scope, live)).line
  }
  const lines = (...all: readonly object[]): string => all.map((one) => `${JSON.stringify(one)}\n`).join('')
  const ready = dueTexts.ready(['S2'])
  expect(await endWith(lines(ruling(1)))).toContain(ready)
  // The drafts themselves are named as open work then, or the work would stand still without a word.
  expect(await endWith(lines(ruling(1), ruling(2, { answer: 'No, not that one.', withdraws: 1 })))).toBe(said([dueTexts.reopened('S1')]))
  // The same decision for longer is still that one.
  const longer = await endWith(lines(ruling(1), ruling(2, { reach: 'work', replaces: 1 })))
  expect([longer?.includes(ready), longer?.includes(dueTexts.reopened('S1'))]).toEqual([true, false])
  // Nor are they named while somebody is at them or is about to be, or while the person's stop stands.
  const open = { plan: { ...planOf(drafts), sessions: [], requirements: [requirement] } as unknown as DueFacts['plan'], helpers: [helper('S1-BUILD', { report: 'a.md' })], log: [judged('S1-BUILD', 'accepted')], rulings: [] }
  const waits = [entry('L-1', 'message', { agent: 'S1-BUILD' })]
  const isNamed = (facts: Partial<DueFacts>): boolean => nameIn({ ...open, ...facts }).line?.includes(dueTexts.reopened('S1')) === true
  expect([isNamed({}), isNamed({ running: ['S1-BUILD'] }), isNamed({ entries: waits }), isNamed({ session: { ...session, stoppedAt: at } })]).toEqual([true, false, false, false])
})

test('of two items that share a file the first alone can begin, and an order nobody started on is named where an item waits for it alone', () => {
  const shared = { paths: ['src/S2.ts', 'src/shared.ts'] }
  const two = planOf(item('S1', { paths: ['src/shared.ts'] }), item('S2', shared), item('S3'))
  const normal = { session: { ...session, way: 'simple' as const } }
  expect(nameIn({ ...normal, plan: two }).line).toBe(said([dueTexts.ready(['S1', 'S3'])]))

  const free = order('S2-BUILD', null, { paths: shared.paths })
  const heir = helper('S2-BUILD-2', { item: 'S2' })
  const unsent = said([dueTexts.unsent('S2-BUILD', ['S1'])])
  const waits = [entry('L-1', 'dispatch', { trigger: 'landed:S9-FIX', agent: 'S2-BUILD' })]
  const alone = (given: Partial<PlannedItem>) => planOf(item('S1', { paths: ['src/shared.ts'] }), item('S2', { ...shared, ...given }))
  const states: readonly (readonly [string, Partial<DueFacts>, string | null])[] = [
    ['its item landed by another agent', { plan: alone({ landed: '0a1b2c3' }), helpers: [heir] }, unsent],
    ['its item given up', { plan: alone({ dropped: 'No.' }) }, unsent],
    ['another agent at work on its item, which holds the files too', { plan: alone({}), helpers: [heir], unlanded: [heir], orders: [free, order(heir.name, null, { paths: shared.paths })] }, null],
    ['its item still to be built', { plan: alone({}) }, said([dueTexts.ready(['S2'])])],
    ['its start waits', { plan: alone({ landed: '0a1b2c3' }), entries: waits }, null],
    ['an agent has started on it', { plan: alone({ landed: '0a1b2c3' }), helpers: [helper('S2-BUILD', { item: 'S2' })] }, said([dueTexts.ready(['S1'])])],
  ]
  for (const [name, facts, line] of states) expect([name, nameIn({ ...normal, orders: [free], ...facts }).line]).toEqual([name, line])
  // While the week holds nobody hears of it, so it counts among what waits for the week.
  const forgotten = { ...nothing, ...normal, plan: alone({ dropped: 'No.' }), orders: [free] }
  expect(nameDue({ ...forgotten, isWeekHeld: true }, []).line).toBeNull()
  expect(findWaiting(forgotten)).toEqual({ entries: [], items: [], others: [dueTexts.unsent('S2-BUILD', ['S1'])] })
})

test('a judged report is named until its next step has begun', () => {
  const work = helper('S1-BUILD')
  const plan = planOf(item('S1'))
  const base = { plan, helpers: [work], filed: ['S1-BUILD.1.json'], unlanded: [work] }
  const lands = [dueTexts.accepted('S1', 'S1-BUILD')]
  const isBack = [dueTexts.sentBack('S1', 'S1-BUILD')]
  const landed = line('landed', { agent: 'S1-BUILD', item: 'S1', commit: '0a1b2c3', paths: [], steps: [] })
  const discarded = line('discarded', { agent: 'S1-BUILD', branches: [], reason: 'No.' })
  const again = [helper('S1-BUILD', { rounds: 2, state: 'running' })]
  const accepted = { ...base, log: [judged('S1-BUILD', 'accepted')] }
  const sent = { ...base, log: [judged('S1-BUILD', 'sent-back')] }
  const next = helper('S1-FIX', { dispatchedAt: late, state: 'stopped' })
  const reader = helper('S1-REVIEW-CODE', { type: 'orchestra:reviewer' })
  const successor = helper('S1-BUILD-2', { state: 'stopped' })
  const waits = (agent: string) => [entry('L-1', 'dispatch', { trigger: 'landed:S9-FIX', agent })]
  const mended = line('landed', { agent: null, item: 'S1', commit: '0a1b2c3', paths: [], steps: [] })
  const kept = [dueTexts.kept('S1', 'S1-BUILD', ['L-4'])]
  // What the checks of the landing say, which landing-reading.test.ts holds.
  const barred = (given: Partial<LandingStand>, more: Partial<DueFacts> = {}) => ({
    ...accepted,
    landings: new Map([['S1', { gap: null, holding: [], builtOn: null, lesser: [], isMended: false, isSeen: false, reason: null, ...given }]]),
    ...more,
  })
  const open = entry('L-4', 'finding', { class: 'important', item: 'S1', from: 'W1 1 F1' })
  const small = entry('L-5', 'finding', { class: 'minor', from: 'S1-REVIEW-CODE 1 F2' })
  const asked = { ...open, kind: 'question', holder: 'person', askedAt: at }
  const unread: Gap = { kind: 'unread', item: 'S1', stage: 'slice' }
  const changed: Gap = { kind: 'changed', item: 'S1' }
  const names = (gap: Gap) => [coveredTexts.gap(gap, { by: 'S1-BUILD' })]
  const held = entry('L-7', 'message', { trigger: 'rounds', agent: 'S1-BUILD' })
  const finder = helper('W1', { type: 'orchestra:reviewer', item: 'S9' })
  const struck = holding({ dropped: { ruling: 1 } })
  const landedBefore = struck === null ? null : { ...struck, items: struck.items?.map((one) => ({ ...one, landed: '0a1b2c3' })) }
  const states: readonly (readonly [string, Partial<DueFacts>, readonly string[]])[] = [
    ['accepted', accepted, lands],
    [
      'accepted, and a reader of it as well',
      {
        ...accepted,
        helpers: [work, reader],
        filed: ['S1-BUILD.1.json', 'S1-REVIEW-CODE.1.json'],
        log: [...accepted.log, judged('S1-REVIEW-CODE', 'accepted')],
      },
      lands,
    ],
    ['accepted, with nothing in the way of its landing', barred({}), lands],
    ['accepted, with an important finding open', barred({ holding: [open] }), kept],
    ['accepted, with one that waits for the person alone', barred({ holding: [asked] }), []],
    [
      'accepted, with a small one that a part builds on',
      barred({ holding: [small], builtOn: { ids: ['L-5'], parts: ['S2'] } }),
      [dueTexts.kept('S1', 'S1-BUILD', ['L-5'], { ids: ['L-5'], parts: ['S2'] })],
    ],
    ['accepted, with a lesser one open', barred({ lesser: [small] }), [dueTexts.lesser('S1', 'S1-BUILD', ['L-5'])]],
    ['the same behind the first repair', barred({ lesser: [small], isMended: true }), lands],
    ['accepted, with one the person holds that nobody asks', barred({ holding: [{ ...open, holder: 'person' }] }), kept],
    ['accepted, with an important finding and a lesser one open', barred({ holding: [open], lesser: [small] }), kept],
    ['accepted and not read, with a lesser one open', barred({ gap: unread, lesser: [small] }), names(unread)],
    ['accepted and not read', barred({ gap: unread }), names(unread)],
    ['accepted and not read, with a finding of its own open', barred({ gap: unread, holding: [open] }), kept],
    // Its finder says next whether what was found is gone.
    ['mended since it was read', barred({ gap: changed, holding: [open] }), names(changed)],
    [
      'mended, while its finder reads that',
      barred({ gap: changed, holding: [open] }, { helpers: [work, finder], running: ['W1'], entries: [open] }),
      [],
    ],
    ['accepted, with a path that may not be changed', barred({ reason: 'No.' }), [dueTexts.heldBack('S1', 'No.')]],
    ['accepted, where nobody can say what keeps it', { ...accepted, landings: null }, []],
    ["the coordinator's own change not read", { own: [{ gap: unread, by: '0a1b2c3' }] }, names(unread)],
    ['the same, while its reader reads it', { own: [{ gap: unread, by: '0a1b2c3' }], helpers: [reader], running: [reader.name] }, []],
    ['what is small and left once all else is done', { together: [{ item: 'S1', ids: ['L-5'] }] }, [coveredTexts.together([{ item: 'S1', ids: ['L-5'] }], true)]],
    ['the same, while the week holds back who would mend it', { together: [{ item: 'S1', ids: ['L-5'] }], isWeekHeld: true }, []],
    ["a message that waits for the person's word on another round of fixes", { helpers: [work], entries: [held], rounds: [] }, []],
    ['the same, once it may go', { helpers: [work], entries: [held], rounds: ['L-7'] }, [dueTexts.entry('L-7', dueTexts.roundsAnswered, 'Do L-7')]],
    [
      'accepted, with a message held',
      { ...accepted, entries: [entry('L-1', 'message', { trigger: 'landed:S9-FIX', agent: 'S1-BUILD' })] },
      [],
    ],
    [
      'the last text of one that ended without a report accepted',
      { ...accepted, helpers: [helper('S1-BUILD', { state: 'ended' })] },
      [dueTexts.acceptedText('S1', 'S1-BUILD', 1)],
    ],
    ['accepted, while a reader reads it', { ...accepted, helpers: [work, reader], running: [reader.name] }, []],
    [
      'accepted, with the report of its reader to be judged',
      { ...accepted, helpers: [work, reader], filed: ['S1-BUILD.1.json', 'S1-REVIEW-CODE.1.json'] },
      [dueTexts.unjudged(reader.name, 1)],
    ],
    [
      'accepted, with the report of its reader sent back',
      { ...accepted, helpers: [work, reader], log: [...accepted.log, judged(reader.name, 'sent-back')] },
      [dueTexts.sentBack('S1', reader.name)],
    ],
    // What it left in its tree is not what was accepted.
    ['accepted and landed', { ...accepted, log: [...accepted.log, landed] }, []],
    ['landed once, and a later round accepted', { ...accepted, log: [landed, ...accepted.log] }, lands],
    // As a document of the plan session, which the coordinator puts in place itself.
    ['accepted, with nothing left to land', { ...accepted, unlanded: [] }, []],
    [
      'landed, and taken back since',
      { ...accepted, log: [...accepted.log, landed], unlanded: [] },
      [dueTexts.ready(['S1'])],
    ],
    ['accepted and at work again', { ...accepted, helpers: again, running: ['S1-BUILD'] }, []],
    ['accepted, with a successor that never went out', { ...accepted, orders: [order(successor.name, 'S1-BUILD')] }, lands],
    [
      'accepted, with a successor that waits to go out',
      { ...accepted, orders: [order(successor.name, 'S1-BUILD')], entries: waits(successor.name) },
      [],
    ],
    [
      'accepted and taken up',
      { ...accepted, helpers: [work, successor], orders: [order(successor.name, 'S1-BUILD')] },
      [],
    ],
    ['sent back', sent, isBack],
    ['sent back, with the older order of a reader', { ...sent, helpers: [work, reader], orders: [order(reader.name)] }, isBack],
    ['sent back and in its next round', { ...sent, helpers: again }, []],
    ['sent back, with an agent at work', { ...sent, helpers: [work, next], running: ['S1-FIX'] }, []],
    [
      'sent back for what its reader found, whose report is then accepted',
      { ...sent, helpers: [work, reader], log: [...sent.log, judged(reader.name, 'accepted')] },
      isBack,
    ],
    ['sent back, and accepted after all', { ...sent, log: [...sent.log, ...accepted.log] }, lands],
    ['sent back and mended by the coordinator', { ...sent, log: [...sent.log, mended] }, []],
    ['sent back, with an order that never went out', { ...sent, orders: [order('S1-FIX')] }, isBack],
    ['sent back, with an order that waits to go out', { ...sent, orders: [order('S1-FIX')], entries: waits('S1-FIX') }, []],
    ['sent back, with another agent gone since', { ...sent, helpers: [work, next], orders: [order('S1-FIX')] }, []],
    [
      'sent back, with the message held',
      { ...sent, entries: [entry('L-1', 'message', { trigger: 'landed:S9-FIX', agent: 'S1-BUILD' })] },
      [],
    ],
    ['sent back and given up', { ...sent, log: [...sent.log, discarded] }, []],
    ['accepted, and its item given up', { ...accepted, plan: planOf(item('S1', { dropped: 'No.' })) }, []],
    ['accepted, and all it was to meet left out since', { ...accepted, plan: holding({ dropped: { ruling: 1 } }, { notBuilt: 'AM-1' }) }, [coveredTexts.unwanted('S1', 'S1-BUILD')]],
    // What was built may be what the person's own step needs.
    ['accepted, and the rest passed on', { ...accepted, plan: holding({ dropped: { ruling: 1 } }, { carried: { holder: 'person', ruling: 1 } }) }, lands],
    ['the same of one that has landed before', { ...accepted, plan: landedBefore }, lands],
    [
      'accepted, and cut off in its next round',
      { ...accepted, helpers: [helper('S1-BUILD', { rounds: 2, state: 'stopped' })] },
      [],
    ],
  ]
  for (const [what, facts, sentences] of states) expect([what, nameIn(facts).line]).toEqual([what, said(sentences)])
})

test('an earlier report nobody judged is named where the last round ended without one, until a later one is judged', () => {
  const failed = helper('S1-BUILD', { rounds: 3, state: 'failed' })
  const action = entry('L-1', 'action', { trigger: 'reported:S1-BUILD' })
  const facts = { helpers: [failed], entries: [action], filed: ['S1-BUILD.1.json', 'S1-BUILD.2.json'] }
  const ended = dueTexts.entry('L-1', dueTexts.unreported('S1-BUILD'), 'Do L-1')
  const states: readonly (readonly [string, readonly LogLine[], readonly string[]])[] = [
    ['none judged', [], [dueTexts.unjudged('S1-BUILD', 2), ended]],
    ['the first judged', [judged('S1-BUILD', 'accepted')], [dueTexts.unjudged('S1-BUILD', 2), ended]],
    // A judgement takes in the rounds before it.
    ['the second judged', [judged('S1-BUILD', 'accepted', 2)], [ended]],
  ]
  for (const [what, log, sentences] of states) expect([what, nameIn({ ...facts, log }).line]).toEqual([what, said(sentences)])
})

test('each thing is named once, and again once its own state has changed', () => {
  const question = (id: string, given: Partial<LedgerEntry> = {}) => entry(id, 'question', { holder: 'person', ...given })
  const landed = item('S1', { landed: '0a1b2c3' })
  const plan = planOf(landed, item('S2'))
  const ends: readonly (readonly [string, Partial<DueFacts>, readonly string[]])[] = [
    ['an item and a question', { plan, entries: [question('L-1')] }, [dueTexts.ready(['S2']), dueTexts.unasked(1)]],
    ['nothing changed', { plan, entries: [question('L-1')] }, []],
    // The coordinator declined the item, and gave it an edge that is met.
    [
      'another edge is met',
      { plan: planOf(landed, item('S2', { after: ['S1'] })), entries: [question('L-1', { askedAt: at })] },
      [dueTexts.ready(['S2'])],
    ],
    ['the question was put', { entries: [question('L-1', { askedAt: at })] }, []],
    ['it is no longer put, and there is one more', { entries: [question('L-1'), question('L-2')] }, [dueTexts.unasked(2)]],
    // Not all fitted into one dialog.
    ['one was answered', { entries: [question('L-2')] }, [dueTexts.unasked(1)]],
    ['the one that is left', { entries: [question('L-2')] }, []],
    // On another round of fixes, of two findings one of which is closed by now.
    ['another one, about what still stands', { entries: [question('L-3', { about: ['L-5', 'L-6'] }), entry('L-5', 'finding')] }, [dueTexts.unasked(1)]],
    ['one about what is gone', { entries: [question('L-4', { about: ['L-5'] })] }, []],
  ]
  let told: readonly string[] = ['what the text on the week noted']
  for (const [what, facts, sentences] of ends) {
    const named = nameIn({ session: { ...session, way: 'simple' }, ...facts }, told)
    expect([what, named.line]).toEqual([what, said(sentences)])
    told = named.told
  }
  expect(told[0]).toBe('what the text on the week noted')
})

test('what a reader proposed to save is named until each proposal has an answer, and what else was found is not', () => {
  const [name, other] = ['shop-1-SAVINGS-READ-PLAN', 'S1-READ-PLAN']
  const from = (id: string, by: string, given: Partial<LedgerEntry> = {}) =>
    entry(id, 'finding', { class: 'optional', from: `${by} 1 F1`, ...given })
  const helpers = [name, other].map((one) => helper(one, { job: 'read-plan', type: 'orchestra:reviewer', rounds: 0 }))
  const orders = [{ ...order(name), checklists: ['/plugin/checklists/estimate.md'] }, order(other)]
  const all = [
    ...[from('L-1', name), from('L-2', name), from('L-3', other), from('L-4', name, { holder: 'person' })],
    ...[from('L-5', name, { class: 'minor' }), from('L-6', name, { class: undefined }), from('L-7', name, { item: 'S4' })],
  ]
  const first = nameIn({ helpers, orders, entries: all })
  expect(first.line).toBe(said([savingsTexts.unanswered(['L-1', 'L-2'])]))
  expect(nameIn({ helpers, orders, entries: all }, first.told).line).toBeNull()
  expect(nameIn({ helpers, orders, entries: all.slice(1) }, first.told).line).toBe(said([savingsTexts.unanswered(['L-2'])]))
  // Where a record or an order cannot be read, nobody can tell which readings there were.
  const four = planOf(...['S1', 'S2', 'S3', 'S4'].map((id) => item(id, { after: ['S9'] })), item('S9', { after: ['S1'] }))
  const thorough = { session: { ...session, way: 'thorough' as const }, plan: four, helpers, orders, entries: all, takenBack: ['shop-1-REQUIREMENTS-READ-PLAN'] }
  expect(nameIn(thorough)).toMatchObject({ savings: { why: 'plan' }, waste: [{ sign: 'firstLook' }] })
  expect(nameIn({ ...thorough, isShut: true })).toMatchObject({ line: null, savings: null, waste: [] })
})

test('an important finding holds the landing of its item while it is asked about or its reader names it again', async () => {
  const shop = `${data}/shop`
  const tree = '/shop/.claude/worktrees/agent-a1'
  const recordsOf = (rounds: number) => ({
    ...agentFiles('a1', 'S1-BUILD', { state: 'reported', rounds }),
    ...agentFiles('a2', 'S1-REVIEW-CODE', { type: 'orchestra:reviewer', state: 'reported', rounds, tree: null, branch: null }),
  })
  const { files = {} } = worked(me, cutAt('-', { way: 'quick' }))
  const plan = JSON.stringify(planOf(item('S1')))
  const folder = inProject(
    makeCaller({ now: Date.parse(at), files: { ...files, ...recordsOf(1), [`${shop}/plan.json`]: plan } }),
  )
  folder.made.run('/shop', ['switch', '-c', 'shop-1'])
  folder.made.run('/shop', ['worktree', 'add', '-b', 'worktree-agent-a1', tree, 'main'])
  folder.files.set(`${tree}/till.ts`, '')
  for (const args of [['add', 'till.ts'], ['commit', '-m', 'till']]) folder.made.run(tree, args)
  folder.state.set('heldWork', 'shop')
  const $ = {
    ...folder.$,
    plugin: { name: 'orchestra', root: '/plugin' },
    agent: { list: () => Promise.resolve([]) },
  } as unknown as EngineInterface
  const scope = await makeScope($, run)
  const call = async (operation: string, input: JsonObject): Promise<void> => {
    await folder.$.clock.sleep(60_000)
    const { exitCode, text } = await answerCall($, makeRegistry($), callOf(operation, 'coordinator', input), run)
    expect([operation, exitCode, text]).toEqual([operation, 0, text])
  }
  /** Both are in this round, which a message began but for the first, and this one's report on it is judged. `lesser` are minor findings. */
  const reports = async (agent: string, round: number, titles: readonly string[] = [], lesser: readonly string[] = []): Promise<void> => {
    await folder.$.clock.sleep(60_000)
    for (const [path, text] of Object.entries(recordsOf(round))) folder.files.set(path, text)
    if (round > 1) await logLine($, scope, 'messaged', { agent, round })
    const lists = { done: [], requirements: [], questions: [], notVerified: [], wrongInBrief: [], besides: [] }
    const about = { class: 'important', place: { path: 'till.ts', symbol: 'total' }, harm: 'A sale is lost.', likelihood: 'high', repair: 'Mend it.' }
    const findings = [...titles, ...lesser].map((title) => ({ ...about, title, proof: 'pnpm test', ...(lesser.includes(title) ? { class: 'minor' } : {}) }))
    const report = { name: agent, round, at, status: 'done', summary: 'Done.', ...lists, findings }
    folder.files.set(`${shop}/reports/${agent}.${String(round)}.json`, JSON.stringify(report))
    await call('judge', { agent, verdict: 'accepted' })
  }
  /** The line at this end, as if none had been told before. */
  const end = async (): Promise<string | null> => {
    const live = await findLiveSession($, scope)
    if (live === null) throw new Error('no live session')
    folder.state.set('toldDue', [])
    return (await dueLine($, scope, live)).line
  }
  const lands = said([dueTexts.accepted('S1', 'S1-BUILD')])
  const kept = (id: string) => said([dueTexts.kept('S1', 'S1-BUILD', [id])])
  const question = { text: 'It still rounds twice. Another round?', options: ['Another round', 'Leave it'], recommended: 'Another round' }
  const steps: readonly (readonly [string, () => Promise<unknown>, string | null])[] = [
    ['built', () => reports('S1-BUILD', 1), lands],
    ['found', () => reports('S1-REVIEW-CODE', 1, ['Rounds twice'], ['Reads badly']), kept('L-1')],
    ['given', () => call('settle', { fix: [{ id: 'L-1', item: 'S1' }] }), kept('L-1')],
    // What is small waits from here on for the one repair before the end.
    ['repaired', () => reports('S1-BUILD', 2), lands],
    ['named again', () => reports('S1-REVIEW-CODE', 2, ['Rounds twice']), kept('L-1')],
    ['given once more', () => call('settle', { fix: [{ id: 'L-1', item: 'S1' }] }), kept('L-1')],
    ['asked', () => call('settle', { ask: [{ id: 'L-1', ...question }] }), said([dueTexts.unasked(1)])],
  ]
  for (const [what, take, line] of steps) {
    await take()
    expect([what, await end()]).toEqual([what, line])
  }
  // A landing at this moment closes nothing either.
  await closeFixed($, scope, 'S1', '0a1b2c3', timeAt(await folder.$.clock.now()))
  const answers = { [question.text]: 'Another round' }
  const asked = { tool: 'AskUserQuestion', questions: [{ question: question.text, options: [{ label: 'Another round' }] }] }
  const goOn = () => Promise.resolve({ result: { answers } } as unknown as ToolCallResult)
  const { context = [] } = await answerAsk($, asked as unknown as ToolCallInput, { ...run, goOn }, { plugin: 'engine' })
  expect(context).toContain(dialogTexts.finding('L-1', 1))
  // From here on the ruling says what is to be done, until something in the plan cites it.
  const shown = await answerCall($, makeRegistry($), callOf('plan-show', 'coordinator'), run)
  expect(shown.text).toContain('ruling 1')
  await reports('S1-BUILD', 3)
  await reports('S1-REVIEW-CODE', 3, ['Rounds twice'])
  expect(await end()).toBe(kept('L-3'))
})

test("a turn's end reads the work's files, and closes a dispatch no start closes once its name was taken in", async () => {
  const shop = `${data}/shop`
  const unordered = holdTexts.unordered('orchestra:writer')
  const ledger = [
    entry('L-1', 'dispatch', { trigger: 'reset', text: unordered }),
    entry('L-2', 'dispatch', { trigger: 'reset', agent: 'S9-BUILD', text: holdTexts.dispatch('S9-BUILD') }),
    entry('L-3', 'question', { holder: 'person' }),
    // What becomes of an action is the coordinator's to say.
    entry('L-5', 'action', { trigger: 'reset' }),
    entry('L-6', 'dispatch', { trigger: 'go-on', text: unordered }),
  ]
  const lines = (all: readonly object[]): string => all.map((one) => `${JSON.stringify(one)}\n`).join('')
  const { files = {} } = worked(me, { way: 'simple' })
  const folder = inProject(
    makeCaller({
      files: {
        ...files,
        ...agentFiles('a1', 'S1-BUILD', { state: 'reported' }),
        ...agentFiles('a2', 'S2-BUILD', { item: 'S2', state: 'reported', tree: null, branch: null }),
        ...agentFiles('a3', 'S3-BUILD', { item: 'S3', tree: null, branch: null }),
        ...agentFiles('a5', 'S5-READ', { item: 'S5', state: 'reported', type: 'orchestra:reviewer', tree: null, branch: null }),
        [`${shop}/reports/S1-BUILD.1.json`]: '{}',
        [`${shop}/reports/S2-BUILD.1.json`]: '{}',
        // Its agent still runs.
        [`${shop}/reports/S3-BUILD.1.json`]: '{}',
        [`${shop}/briefs/S4-READ.md`]: 'Agent: S4-READ\nJob: read-plan\nItem: S4 · Four\n',
        [`${shop}/plan.json`]: JSON.stringify(
          planOf(item('S1'), item('S2'), item('S3'), item('S4'), item('S5', { paths: [] })),
        ),
        [`${shop}/log/0001.jsonl`]: lines([judged('S1-BUILD', 'accepted')]),
        [`${shop}/ledger/0001.jsonl`]: lines(ledger.map((one) => ({ ...one, event: 'open' }))),
      },
    }),
  )
  const tree = '/shop/.claude/worktrees/agent-a1'
  // The branch that a landing would go to.
  folder.files.set(`${shop}/work.json`, (folder.files.get(`${shop}/work.json`) ?? '').replace('"branch":null', '"branch":"shop-1"'))
  folder.made.run('/shop', ['switch', '-c', 'shop-1'])
  folder.made.run('/shop', ['worktree', 'add', '-b', 'worktree-agent-a1', tree, 'main'])
  folder.files.set(`${tree}/till.ts`, '')
  for (const args of [['add', 'till.ts'], ['commit', '-m', 'till']]) folder.made.run(tree, args)
  const list = () => Promise.resolve([{ id: 'a3', type: 'orchestra:writer', status: 'running' }])
  const shut = new Set<string>()
  const read = (path: string): Promise<string> =>
    shut.has(path) ? Promise.reject(new Error(`$.fs.read(${path}) failed: EBUSY`)) : folder.$.fs.read(path)
  const plugin = { root: '/plugin' }
  const $ = { ...folder.$, plugin, agent: { list }, fs: { ...folder.$.fs, read } } as unknown as EngineInterface
  const scope = await makeScope($, run)
  const end = async (): Promise<string | null> => {
    const live = await findLiveSession($, scope)
    if (live === null) throw new Error('no live session')
    return (await dueLine($, scope, live)).line
  }
  const closed = (): boolean => (folder.files.get(`${shop}/ledger/0001.jsonl`) ?? '').includes('"close"')

  const logOf = (): string => folder.files.get(`${shop}/log/0001.jsonl`) ?? ''
  const report = dueTexts.unjudged('S2-BUILD', 1)
  const entries = [
    dueTexts.entry('L-1', dueTexts.weekFree, unordered),
    dueTexts.entry('L-2', dueTexts.weekFree, holdTexts.dispatch('S9-BUILD')),
    dueTexts.entry('L-5', dueTexts.weekFree, 'Do L-5'),
    dueTexts.entry('L-6', dueTexts.wentOn, unordered),
  ]
  // Nobody read it yet, and the level asks for a reader.
  const items = [dueTexts.ready(['S4']), coveredTexts.gap({ kind: 'unread', item: 'S1', stage: 'slice' }, { by: 'S1-BUILD' })]
  // What a file another program holds would have said is not taken for nothing, and is named at the next end.
  const held: readonly (readonly [string, readonly string[]])[] = [
    [`${shop}/briefs/S4-READ.md`, [report, ...entries, dueTexts.ready(['S4']), dueTexts.unasked(1)]],
    [`${shop}/agents/S3-BUILD.json`, [report, ...entries, dueTexts.unasked(1)]],
    [`${shop}/ledger/0001.jsonl`, [report]],
    [`${shop}/log/0001.jsonl`, [...entries, dueTexts.unasked(1)]],
  ]
  for (const [path, sentences] of held) {
    shut.add(path)
    expect([path, await end()]).toEqual([path, said(sentences)])
    // Nor is a look noted that could not see every reader and every agent.
    if (/briefs|agents/.test(path)) expect([path, logOf().includes('"waste"')]).toEqual([path, false])
    shut.clear()
    folder.state.set('toldDue', [])
  }
  // A line that is broken for good costs itself alone.
  folder.files.set(`${shop}/log/0001.jsonl`, `{\n${folder.files.get(`${shop}/log/0001.jsonl`) ?? ''}`)
  expect(await end()).toBe(said([report, ...entries, ...items, dueTexts.unasked(1)]))
  expect(closed()).toBe(false)
  // While the person is away a further question is kept for their return.
  const record = JSON.parse(folder.files.get(`${shop}/work.json`) ?? '') as object
  folder.files.set(`${shop}/work.json`, JSON.stringify({ ...record, away: { since: at } }))
  const further = { ...entry('L-4', 'question', { holder: 'person' }), event: 'open' }
  folder.files.set(`${shop}/ledger/0001.jsonl`, `${folder.files.get(`${shop}/ledger/0001.jsonl`) ?? ''}${lines([further])}`)
  expect(await end()).toBeNull()
  const last = (folder.files.get(`${shop}/ledger/0001.jsonl`) ?? '').trim().split('\n').slice(ledger.length + 1)
  expect(last.map((one) => JSON.parse(one) as object)).toMatchObject(
    ['L-1', 'L-6'].map((id) => ({ id, event: 'close', how: 'named' })),
  )

  // The ends before looked at five parts, and the log says so.
  const requirement = { id: 'REQ-1', statement: 'It adds up.', source: 'derived: the till', proof: 'pnpm test', kind: 'test' }
  const grown = ['S6', 'S7', 'S8'].map((id) => item(id, { requirements: ['REQ-1'], after: ['S3'] }))
  const plan = JSON.parse(folder.files.get(`${shop}/plan.json`) ?? '') as { readonly items: readonly PlannedItem[] }
  folder.files.set(`${shop}/plan.json`, JSON.stringify({ ...plan, requirements: [requirement], items: [...plan.items, ...grown] }))
  expect(await end()).toBe(said([savingsTexts.due, wasteTexts.grown(5, 8, ['S6', 'S7', 'S8'])]))
  expect(await end()).toBeNull()
})

test('what is left to be mended together waits for the week like a start, so the person hears of it and it goes on after the reset', async () => {
  const made = await reviewed({ plan: { items: [item('S1')] }, files: { [`${data}/my-settings.json`]: '{"usageStopPercent":95,"continueAfterReset":true}' } })
  const built = await made.build('S1-BUILD')
  await made.read(['R1'], built)
  expect((await made.call('land', { agent: 'S1-BUILD' })).exitCode).toBe(0)
  const submitted: string[] = []
  const resetsAt = new Date((await made.$.clock.now()) + 5 * 60 * 60_000).toISOString()
  const $ = {
    ...made.$,
    session: {
      ...made.$.session,
      id: () => Promise.resolve(me),
      usage: () => Promise.resolve({ context: {}, rateLimits: [{ kind: 'seven_day', percentUsed: 96, resetsAt }], promptCache: {} }),
    },
    prompt: { submit: ({ text }: { text: string }) => (submitted.push(text), Promise.resolve({ text })) },
  } as unknown as EngineInterface
  /** What is said of the stop as a turn ends. */
  const turn = async (): Promise<string | null> => {
    const scope = await makeScope($, run)
    const live = await findLiveSession($, scope)
    return live === null ? null : weekLine($, scope, live, true)
  }
  expect(await turn()).toBeNull()
  await made.find('L-1', 'R1', { class: 'minor' })
  expect(await turn()).toContain('the rest of the work waits')
  await made.$.clock.sleep(6 * 60 * 60_000)
  // The timer waits for a digest too, which no number of settled promises lets through.
  for (let round = 0; round < 50 && submitted.length === 0; round += 1) {
    await keyOf('/shop')
    for (let turns = 0; turns < 200; turns += 1) await Promise.resolve()
  }
  expect(submitted).toEqual([expect.stringContaining(coveredTexts.together([{ item: 'S1', ids: ['L-1'], isOwnUnread: true }], true))])
})
