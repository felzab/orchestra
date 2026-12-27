// What `plan-show` names as missing in a plan, and with which exit code.
import type { EngineInterface } from 'claude-code'
import { expect, test } from 'claude-code/testing'
import type { PlanGaps } from '../mod/core/plan-gaps.ts'
import type { Amendment, Plan, PlannedItem, PlannedRequirement, Ruling, Work } from '../mod/core/records.ts'
import { answerCall } from '../mod/ops/do.ts'
import { planParts } from '../mod/ops/end-plan.ts'
import { end } from '../mod/ops/end.ts'
import { planShow } from '../mod/ops/plan-show.ts'
import { gapLines } from '../mod/text/plan-gaps.ts'
import { planShowTexts } from '../mod/text/plan-show.ts'
import { wasteTexts } from '../mod/text/savings.ts'
import { callOf, data, makeCaller, me, recorded, run, worked } from './caller.ts'

const shop = `${data}/shop`
const at = recorded.createdAt

/** One that names no session. */
const loose = (number: number, source = `sentence ${String(number)}`): PlannedRequirement => ({
  ...{ id: `REQ-${String(number)}`, statement: 'The till adds up.', source, proof: 'pnpm test', kind: 'test' },
})
const requirement = (number: number, change: Partial<PlannedRequirement> = {}): PlannedRequirement => ({
  ...{ ...loose(number), session: 'shop-1' },
  ...change,
})
const item = (id: string, requirements: readonly string[], change: Partial<PlannedItem> = {}): PlannedItem => ({
  ...{ id, title: 'The till', paths: ['src/till.ts'], requirements, premises: [], tier: false, face: false, flows: [] },
  ...change,
})
const planned = (number: number, state: 'running' | 'planned'): Plan['sessions'][number] => ({
  ...{ number, name: `shop-${String(number)}`, state, specification: null, preconditions: [] },
})
const ruling = (number: number, change: Partial<Ruling> = {}): Ruling => ({
  ...{ number, at, session: 'shop-1', question: null, options: [], recommended: null, answer: 'Yes', reach: 'work' },
  ...{ source: 'chat', withdraws: null, sets: null, note: null, replaces: null },
  ...change,
})
const amendment = (given: Partial<Amendment>): Amendment => ({
  ...{ id: 'AM-1', at, changes: [], reason: 'It was wrong.', evidence: 'pnpm test', decidedBy: 'person' },
  ...{ ruling: null, specificationLines: [], costOfReversal: 'Nothing.' },
  ...given,
})

/** The ledger with a finding the person was asked about and that this ruling answered, and with a plain question. */
const onFinding = (number: number, mark: object = { class: 'minor' }): Readonly<Record<string, string>> => {
  const asked = { at, kind: 'question', text: 'Shall it print?', holder: 'person' }
  const lines = [
    { ...asked, id: 'L-1', event: 'open', kind: 'finding', holder: 'coordinator', ...mark },
    { ...asked, id: 'L-1', event: 'change' },
    { ...asked, id: 'L-2', event: 'open' },
    ...[1, 2].map((id) => ({ id: `L-${String(id)}`, at, event: 'close', how: 'answered', evidence: `ruling ${String(number + id - 1)}` })),
  ]
  return { [`${shop}/ledger/0001.jsonl`]: lines.map((one) => `${JSON.stringify(one)}\n`).join('') }
}

/** The ledger with a question of an agent's that this line settles. */
const settledBy = (line: object): Readonly<Record<string, string>> => {
  const asked = { id: 'L-1', at, event: 'open', kind: 'question', text: 'Who waits?', holder: 'coordinator', agent: 'S1-BUILD' }
  return { [`${shop}/ledger/0001.jsonl`]: [asked, { id: 'L-1', at, ...line }].map((one) => `${JSON.stringify(one)}\n`).join('') }
}

/** The ledger with an important finding that was closed so without having been asked about. */
const closedAs = (how: string, evidence: string): Readonly<Record<string, string>> => {
  const found = { id: 'L-1', at, event: 'open', kind: 'finding', text: 'The rounding is off', holder: 'coordinator', class: 'important' }
  return { [`${shop}/ledger/0001.jsonl`]: [found, { id: 'L-1', at, event: 'close', how, evidence }].map((one) => `${JSON.stringify(one)}\n`).join('') }
}

/** What one case changes in a sound plan. */
interface Changed {
  readonly requirements?: readonly PlannedRequirement[]
  readonly items?: readonly PlannedItem[]
  readonly plan?: Partial<Plan>
  readonly rulings?: readonly Ruling[]
  readonly amendments?: readonly Amendment[]
  readonly session?: Partial<Work['sessions'][number]>
  readonly files?: Readonly<Record<string, string>>
}

/**
 * A folder that `holder` works in, whose `show` calls `plan-show`. The plan is sound but for `changed`: the first
 * sentence is built now, the second in a later session, on no item yet, and the third is context. One answer holds for its
 * question alone.
 */
function shopOf(
  { requirements, items, plan, rulings = [], amendments = [], session = {}, files = {} }: Changed,
  holder = 'other',
) {
  const lines = (list: readonly object[]): string => list.map((one) => `${JSON.stringify(one)}\n`).join('')
  const sound: Plan = {
    format: 1,
    sessions: [planned(1, 'running'), planned(2, 'planned')],
    requirements: requirements ?? [requirement(1), requirement(2, { session: 'shop-2' })],
    items: items ?? [item('S1', ['REQ-1'])],
    context: [3],
    ...plan,
  }
  const engine = makeCaller({
    files: {
      ...worked(holder, session).files,
      [`${shop}/plan.json`]: JSON.stringify(sound),
      [`${shop}/request.md`]: '1. I want a till.\n2. It prints.\n\n## 2026-01-03\n\n3. The shop is small.\n',
      [`${shop}/rulings.jsonl`]: lines([ruling(1, { reach: 'question' }), ...rulings]),
      ...(amendments.length === 0 ? {} : { [`${shop}/amendments.jsonl`]: lines(amendments) }),
      ...files,
    },
  })
  const $ = { ...engine.$, agent: { list: () => Promise.resolve([]) } } as unknown as EngineInterface
  const registry = { operations: [planShow($), end($, planParts($))] }
  const call = (name: string) => answerCall($, registry, callOf(name, 'coordinator'), run)
  return { ...engine, show: () => call('plan-show'), end: () => call('end') }
}
const show = (changed: Changed) => shopOf(changed).show()

const none: PlanGaps = { sentences: [], rulings: [], answers: [], again: [], baseless: [], outdated: [], unplaced: [], unowned: [], bare: [], early: [], unsaid: [] }

test('each gap is named by its id with exit code 1, and what is settled elsewhere is not named', async () => {
  const both = [requirement(1), requirement(2, { session: 'shop-2' })]
  const cites = (source: string) => [...both, requirement(3, { source, session: 'shop-2' })]
  const evidence = [{ at, kind: 'test', what: 'pnpm test', result: '0', commit: null, landing: null }] as const
  const answered = (number: number, change: Partial<Ruling> = {}) => ruling(number, { reach: 'question', source: 'dialog', ...change })
  const wide = [ruling(2, { reach: 'session' }), ruling(3, { replaces: 2 })]
  const planning = { ...recorded, kind: 'plan', sessions: recorded.sessions.map((one) => ({ ...one, name: 'shop-plan' })) }
  const reviewing = { ...recorded, kind: 'review', sessions: recorded.sessions.map((one) => ({ ...one, way: 'simple' })) }
  const bare = (id: string, held: readonly string[], change = {}): PlannedItem =>
    item(id, held, { ...{ tier: undefined, face: undefined, flows: undefined }, ...change })
  const onStage = (change: Partial<PlannedItem> = {}) => [item('S1', ['REQ-1'], { stage: 'slice', ...change })]
  const ofKind = (kind: Work['kind']) => ({ [`${shop}/work.json`]: JSON.stringify({ ...recorded, kind }) })
  // The second belongs to a later session, and the third changes no file.
  const unsaid = [
    ...[bare('S1', ['REQ-1']), bare('S2', ['REQ-2']), bare('S3', ['REQ-1'], { paths: [] })],
    bare('S4', ['REQ-1'], { tier: 'high', flows: [] }),
  ]
  const cases: readonly (readonly [string, Changed, Partial<PlanGaps>])[] = [
    ['a sound plan', {}, {}],
    ['a sentence nobody cites', { plan: { context: [] } }, { sentences: [3] }],
    // Given in the middle of the work, and asked for until a requirement cites it.
    ['a ruling nobody cites', { rulings: [ruling(2, { answer: 'Yes, but the German way' })] }, { rulings: [2] }],
    ['one a requirement cites', { rulings: [ruling(2)], requirements: cites('ruling 2') }, {}],
    ['one an amendment cites', { rulings: [ruling(2)], amendments: [amendment({ ruling: 2 })] }, {}],
    ['one marked as context', { rulings: [ruling(2)], plan: { context: [3, 'ruling 2'] } }, {}],
    [
      'a yes to a finding, for its question alone, and one that took its place',
      { files: onFinding(1), rulings: [ruling(2, { reach: 'question' }), ruling(3, { reach: 'question', answer: 'No', replaces: 1 })] },
      { rulings: [3] },
    ],
    ['a yes to a thing an agent met beside its task', { files: onFinding(1, { from: 'S1-BUILD 1 B1' }) }, { rulings: [1] }],
    [
      'a yes to a finding that was closed by it without having been asked',
      { files: closedAs('ruled', 'ruling 2'), rulings: [ruling(2, { reach: 'question', answer: 'Yes, repair it' })] },
      { rulings: [2] },
    ],
    ['the same once a requirement cites it', { files: closedAs('ruled', 'ruling 2'), rulings: [ruling(2, { reach: 'question' })], requirements: cites('ruling 2') }, {}],
    ['a finding that was closed as repaired', { files: closedAs('fixed', 'ruling 2'), rulings: [ruling(2, { reach: 'question' })] }, {}],
    ['one that a question of an agent ended with', { files: settledBy({ event: 'close', how: 'ruled', evidence: 'ruling 2' }), rulings: [ruling(2)] }, {}],
    ['one by which a finding was left', { files: settledBy({ event: 'change', holder: 'person', ruling: 3 }), rulings: wide }, {}],
    ['one for the session', { rulings: [ruling(2, { reach: 'session' })] }, {}],
    // The program acts on both by itself.
    ['one that sets a value, and a withdrawal', { rulings: [ruling(2, { sets: { away: true } }), ruling(3, { withdraws: 2 })] }, {}],
    [
      'one taken back of two',
      { rulings: [ruling(2), ruling(3), ruling(4, { withdraws: 2 })], requirements: cites('ruling 2, ruling 3') },
      {},
    ],
    ['a widened one cited by its first number', { rulings: wide, requirements: cites('ruling 2') }, {}],
    ['the same by its second', { rulings: wide, requirements: cites('ruling 3') }, {}],
    ['a widened one nobody cites', { rulings: wide }, { rulings: [3] }],
    [
      'one taken back, which a requirement rests on alone',
      { rulings: [...wide, ruling(4, { withdraws: 3 })], requirements: cites('ruling 2') },
      { baseless: ['REQ-3'] },
    ],
    [
      'the same beside other words',
      { rulings: [ruling(2), ruling(3, { answer: 'No', replaces: 2 })], requirements: cites('ruling 2, derived: L-7') },
      { rulings: [3] },
    ],
    [
      'an answer that was changed after a requirement took it in beside a sentence, or taken back',
      {
        rulings: [ruling(2, { reach: 'question' }), ruling(3, { reach: 'question' }), ruling(4, { reach: 'question', answer: 'No', replaces: 2 }), ruling(5, { withdraws: 3 })],
        requirements: [requirement(1, { source: 'sentence 1, ruling 2, ruling 3' }), both[1] ?? requirement(2)],
      },
      { outdated: [['REQ-1', 4], ['REQ-1', 5]] },
    ],
    [
      'the same once it goes by the one that counts, or nothing changes by it',
      {
        rulings: [ruling(2, { reach: 'question' }), ruling(3, { reach: 'question' }), ruling(4, { reach: 'question', answer: 'No', replaces: 2 }), ruling(5, { withdraws: 3 })],
        requirements: [requirement(1, { source: 'sentence 1, ruling 2, ruling 4' }), requirement(2, { source: 'sentence 2, ruling 3', session: 'shop-2' })],
        plan: { context: [3, 'ruling 5'] },
      },
      {},
    ],
    [
      'a mark nobody said, at the level thorough',
      { items: unsaid, session: { way: 'thorough' } },
      { unsaid: [['tier', ['S1']], ['face', ['S1', 'S4']], ['flows', ['S1']]] },
    ],
    [
      'the same in a review, where nobody reads by the tier',
      { items: unsaid, files: { [`${shop}/work.json`]: JSON.stringify({ ...recorded, kind: 'review' }) } },
      { unsaid: [['face', ['S1', 'S4']], ['flows', ['S1']]] },
    ],
    [
      'the same on a document of the plan, in a session that plans',
      { items: [item('S1', ['REQ-1']), bare('S2', [])], files: { [`${shop}/work.json`]: JSON.stringify(planning) } },
      { bare: [{ id: 'S2', unknown: [] }] },
    ],
    ['at simple the one mark its reader goes by', { items: unsaid, session: { way: 'simple' } }, { unsaid: [['face', ['S1', 'S4']]] }],
    ['the same mark for a research', { items: unsaid, files: { [`${shop}/work.json`]: JSON.stringify({ ...recorded, kind: 'research', sessions: recorded.sessions.map((one) => ({ ...one, way: 'simple' })) }) } }, { unsaid: [['face', ['S1', 'S4']]] }],
    [
      'nothing at simple in a review, whose parts bear their own',
      { items: unsaid, files: { [`${shop}/work.json`]: JSON.stringify(reviewing) } },
      {},
    ],
    ['a requirement on no item', { items: [] }, { unplaced: ['REQ-1'] }],
    ['one on an item given up', { items: [item('S1', ['REQ-1'], { dropped: 'Not wanted' })] }, { unplaced: ['REQ-1'] }],
    ['one that was dropped before', { items: [], requirements: [requirement(1, { dropped: { ruling: 1 } }), ...both.slice(1)] }, {}],
    // The person wants it after all.
    [
      'one dropped by a decision they took back',
      {
        items: [],
        rulings: [ruling(2), ruling(3, { withdraws: 2 })],
        requirements: [requirement(1, { source: 'sentence 1, ruling 2', dropped: { ruling: 2 } }), ...both.slice(1)],
      },
      { sentences: [1], again: [['REQ-1', 3]] },
    ],
    [
      'one not built by such a decision',
      {
        items: [],
        rulings: [ruling(2), ruling(3, { withdraws: 2 })],
        amendments: [amendment({ ruling: 2 })],
        requirements: [requirement(1, { notBuilt: 'AM-1' }), ...both.slice(1)],
      },
      { sentences: [1], again: [['REQ-1', 3]] },
    ],
    [
      'one derived from the plan and dropped so, and one that was carried so',
      {
        // The first was given another reach before it was taken back.
        rulings: [ruling(2), ruling(3), ruling(4, { replaces: 2, reach: 'session' }), ruling(5, { withdraws: 4 }), ruling(6, { replaces: 3, answer: 'Do it' })],
        requirements: [...both, requirement(3, { source: 'derived: S1', dropped: { ruling: 2 } }), requirement(4, { source: 'sentence 1', carried: { holder: 'person', ruling: 3 } })],
      },
      { rulings: [6], again: [['REQ-3', 5], ['REQ-4', 6]] },
    ],
    [
      'the same once a new requirement cites the last word, or nothing is to be built for it',
      {
        rulings: [ruling(2), ruling(3), ruling(4, { withdraws: 2 }), ruling(5, { withdraws: 3 })],
        requirements: [
          ...[...both, requirement(3, { source: 'derived: S1', dropped: { ruling: 2 } }), requirement(4, { source: 'derived: S1', dropped: { ruling: 3 } })],
          requirement(5, { source: 'ruling 4', session: 'shop-2' }),
        ],
        plan: { context: [3, 'ruling 5'] },
      },
      {},
    ],
    ['one amended as not built', { items: [], requirements: [requirement(1, { notBuilt: 'AM-1' }), ...both.slice(1)] }, {}],
    [
      'one carried to the person, by a ruling for the whole work',
      {
        items: [],
        rulings: [ruling(2)],
        requirements: [requirement(1, { carried: { holder: 'person', ruling: 2 } }), ...both.slice(1)],
      },
      {},
    ],
    [
      'one carried to a session that has begun since',
      { items: [], requirements: [requirement(1, { carried: { holder: 'shop-1', ruling: null } }), ...both.slice(1)] },
      { unplaced: ['REQ-1'] },
    ],
    [
      'an item with no requirement, and one with an id nobody knows',
      { items: [item('S1', ['REQ-1']), item('S2', []), item('S3', ['REQ-9']), item('S4', [], { dropped: 'Done' })] },
      { bare: [{ id: 'S2', unknown: [] }, { id: 'S3', unknown: ['REQ-9'] }] },
    ],
    ['the item of a stage of the review', { items: [item('S1', ['REQ-1']), item('S2', [], { stage: 'whole', paths: [] })] }, {}],
    // The parts of a review are stages, and `plan` takes a requirement on them. In no other work is anything done there.
    ['a requirement on a part of a review alone', { items: onStage(), files: ofKind('review') }, {}],
    ['the same on a part that was given up', { items: onStage({ dropped: 'Not wanted' }), files: ofKind('review') }, { unplaced: ['REQ-1'] }],
    ['a requirement of a review on nothing', { items: [], files: ofKind('review') }, { unplaced: ['REQ-1'] }],
    ...(['build', 'research', 'question'] as const).map(
      (kind) => [`one on a stage alone, in a work of the kind ${kind}`, { items: onStage(), files: ofKind(kind) }, { unplaced: ['REQ-1'] }] as const,
    ),
    [
      'the same where the review before had shown it to hold',
      { items: onStage(), requirements: [requirement(1, { evidence }), ...both.slice(1)], session: { branch: null } },
      {},
    ],
    // As `open` leaves a small work: its plan names no session.
    ['a work of one session', { plan: { sessions: [] }, requirements: [loose(1, 'sentence 1, sentence 2')] }, {}],
    [
      'a requirement of no session, in a session that plans',
      { files: { [`${shop}/work.json`]: JSON.stringify(planning) }, requirements: [...both, loose(3)] },
      { unowned: ['REQ-3'] },
    ],
    // One the coordinator gave this reach itself, one with a wider reach, one that is cited, and one on a finding.
    [
      'an answer of a dialog and one of a page, in a session that plans',
      {
        files: { [`${shop}/work.json`]: JSON.stringify(planning), ...onFinding(7) },
        requirements: cites('ruling 6'),
        rulings: [answered(2), answered(3, { source: 'page' }), ...[4, 5].map((one) => answered(one, one === 4 ? { source: 'chat' } : { reach: 'session' })), answered(6), answered(7)],
      },
      { answers: [2, 3], rulings: [7] },
    ],
    ['the same marked as context', { files: { [`${shop}/work.json`]: JSON.stringify(planning) }, rulings: [answered(2)], plan: { context: [3, 'ruling 2'] } }, {}],
    ['the same in a session that builds', { rulings: [answered(2)] }, {}],
    [
      'an answer of a page that asks for a change or holds a note, in a session that builds, and none that agrees',
      {
        rulings: [
          answered(2, { source: 'page', recommended: 'fits', answer: 'change', note: 'say My orders' }),
          answered(3, { source: 'page', recommended: 'Round', answer: 'Square' }),
          answered(4, { source: 'page', recommended: 'Round', answer: 'Round', note: 'and a bit larger' }),
          answered(5, { source: 'page', recommended: 'Round', answer: 'Round' }),
          answered(6, { source: 'page', recommended: null, answer: 'fits' }),
        ],
      },
      { rulings: [2, 3, 4] },
    ],
    [
      'a session that needs a later one',
      { requirements: [requirement(1, { needs: ['REQ-2'] }), requirement(2, { session: 'shop-2' })] },
      { early: [['REQ-1', 'REQ-2']] },
    ],
    [
      'the same once it is proven',
      {
        requirements: [requirement(1, { needs: ['REQ-2'], evidence }), requirement(2, { session: 'shop-2' })],
        session: { branch: null },
      },
      {},
    ],
  ]
  for (const [name, changed, gaps] of cases) {
    const { text, exitCode } = await show(changed)
    const lines = gapLines({ ...none, ...gaps }).map((line) => `- ${line}`)
    const end = lines.length === 0 ? planShowTexts.noGaps : [planShowTexts.gapsHeading, ...lines].join('\n')
    expect([name, text.split('\n\n').at(-1), exitCode]).toEqual([name, end, lines.length === 0 ? 0 : 1])
  }
})

test('an answer nobody cites and a mark nobody said keep no session open, since the yes to the plan is such an answer itself', async () => {
  const planning = JSON.parse(worked(me).files?.[`${shop}/work.json`] ?? '') as Work
  const sessions = planning.sessions.map((one) => ({ ...one, name: 'shop-plan', branch: null, base: null }))
  const files = { [`${shop}/work.json`]: JSON.stringify({ ...planning, kind: 'plan', sessions }) }
  const approved = ruling(2, { reach: 'question', source: 'dialog' })
  const { show, end } = shopOf({ files, rulings: [approved], plan: { sessions: [planned(1, 'planned'), planned(2, 'planned')] } }, me)
  expect([(await show()).exitCode, (await end()).exitCode]).toEqual([1, 0])
  const building = shopOf({ items: [item('S1', ['REQ-1'], { tier: undefined })], session: { way: 'thorough' } }, me)
  const says = gapLines({ ...none, unsaid: [['tier', ['S1']]] }).join('')
  expect([(await building.show()).text.includes(says), (await building.end()).text.includes(says)]).toEqual([true, false])
})

test('what a review showed to hold stays so once its session builds, on whatever item it stands, and what is to be built has to land', async () => {
  // As `prove` took it while the session had no branch.
  const evidence = [{ at, kind: 'test', what: 'pnpm test', result: '0', commit: null, landing: null }] as const
  const requirements = [requirement(1, { evidence }), requirement(2, { session: 'shop-2' })]
  const part = item('S2', [], { stage: 'slice', paths: ['src/till.ts', 'src/tax.ts'] })
  const cases: readonly (readonly [string, readonly PlannedItem[], boolean])[] = [
    ['on a part of the review', [item('S1', ['REQ-1'], { stage: 'slice' })], true],
    ['on an item named beforehand, which was cut as such a part', [item('S1', ['REQ-1']), part], true],
    ['on an item that repairs what was found there', [part, item('S3', ['REQ-1'])], false],
    ['on an item no reader was given', [item('S1', ['REQ-1'], { paths: ['src/sign.ts'] }), part], false],
  ]
  for (const [name, items, holds] of cases) {
    const { show, end } = shopOf({ requirements, items, session: { branch: 'shop-1', base: 'main' } }, me)
    const line = (await show()).text.split('\n').find((one) => one.startsWith('- REQ-1 ')) ?? ''
    expect([name, line.includes(': shown to hold · '), (await end()).exitCode]).toEqual([name, holds, holds ? 0 : 1])
  }
})

test('only a requirement still to be built here is said to be on no part of the plan, and no stage of the review is listed', async () => {
  const cases: readonly (readonly [Partial<PlannedRequirement>, string])[] = [
    [{}, 'still open · not yet given to any part of the plan · shop-1'],
    [{ dropped: { ruling: 1 } }, 'given up on your word · shop-1'],
    [{ notBuilt: 'AM-1' }, 'left out by a change of the plan · shop-1'],
    [{ carried: { holder: 'person', ruling: 1 } }, 'passed on to you · shop-1'],
  ]
  for (const [change, says] of cases) {
    const { text } = await show({ items: [item('S9', [], { stage: 'whole' })], requirements: [requirement(1, change)] })
    expect(text).not.toContain('S9')
    expect(text).toContain(`- REQ-1 "The till adds up.": ${says}\n`)
  }
})

test('what cannot be read may hold a wish, so it is named with exit code 1', async () => {
  for (const file of ['rulings.jsonl', 'amendments.jsonl', 'ledger/0001.jsonl', 'plan.json']) {
    const { text, exitCode } = await show({ files: { [`${shop}/${file}`]: '{"number": 1,\n' } })
    expect([file, text.includes(`${shop}/${file}`), exitCode]).toEqual([file, true, 1])
  }
})

test('a sign of waste stands beside the plan once, for the conversation that holds the folder, and changes no exit code', async () => {
  const [one, two] = [requirement(1), requirement(2, { source: 'derived: the till' })]
  const plan = { context: [2, 3] }
  const grown = { requirements: [one, two], items: [item('S1', ['REQ-1']), item('S2', ['REQ-2'])], plan }
  for (const [holder, sentences] of [['other', []], [me, [wasteTexts.grown(1, 2, ['S2'])]]] as const) {
    const { show, files } = shopOf({ requirements: [one], plan, session: { way: 'simple' } }, holder)
    const sound = await show()
    expect([holder, sound.exitCode, sound.text.endsWith(planShowTexts.noGaps)]).toEqual([holder, 0, true])
    files.set(`${shop}/plan.json`, shopOf(grown).files.get(`${shop}/plan.json`) ?? '')
    const [first, second] = [await show(), await show()]
    expect([holder, first]).toEqual([holder, { ...second, text: [second.text, ...sentences].join('\n\n') }])
    expect([second.exitCode, second.text.endsWith(planShowTexts.noGaps)]).toEqual([0, true])
    // What was noted or read is then not known, so that file is named and nothing else is said.
    files.set(`${shop}/agents/S1-BUILD.json`, '{')
    const shut = (await show()).text.slice(second.text.length)
    expect([holder, shut.includes(`${shop}/agents/S1-BUILD.json`)]).toEqual([holder, holder === me])
  }
})
