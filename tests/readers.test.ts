// Who reads what at each level and stage of the review, each order written down whole.
import { expect, test } from 'claude-code/testing'
import { isOneOfOnePart, isStage, isUsedAlone, planReaders, type ReaderPlan, type ReadersAsked } from '../mod/core/readers.ts'
import type { Plan, PlannedItem, PlannedRequirement } from '../mod/core/records.ts'

/** The item `S<n>`, which holds the requirement `REQ-<n>` and one path of code. */
const item = (number: number, given: Partial<PlannedItem> = {}): PlannedItem => ({
  ...{ id: `S${String(number)}`, title: 'A part', paths: [`src/${String(number)}.ts`] },
  ...{ requirements: [`REQ-${String(number)}`], premises: [] },
  ...given,
})
const order = (given: Pick<ReaderPlan, 'job' | 'perspectives'> & Partial<ReaderPlan>): ReaderPlan => ({
  ...{ checklists: null, items: [], flows: [], files: [], asks: [], holds: [], questions: [], carries: [] },
  ...given,
})
/** What is asked, by default of one of several items in work that builds at `thorough`. */
const askedOf = (given: Partial<ReadersAsked>): ReadersAsked => ({
  ...{ stage: 'slice', way: 'thorough', kind: 'build', items: [], item: null, changedLines: 700, left: [] },
  ...{ isHighByPath: false, isInCommit: true, hasRemote: false, isOnePart: false },
  changed: [...(given.items ?? []), ...(given.item ? [given.item] : [])].flatMap(({ paths }) => paths),
  ...given,
})
const ask = (given: Partial<ReadersAsked>): readonly ReaderPlan[] => planReaders(askedOf(given))

const ids = (...numbers: readonly number[]): readonly string[] => numbers.map((number) => `S${String(number)}`)
const requirements = (...numbers: readonly number[]): readonly string[] => numbers.map((number) => `REQ-${String(number)}`)

const words = item(1, { paths: ['docs/a.md'] })
const both = item(1, { paths: ['src/1.ts', 'docs/a.md'], flows: ['Buy'] })
/** The reader of one item, of code where nothing else is given. */
const slice = order({
  ...{ job: 'review-code', perspectives: ['code'], items: ids(1), asks: requirements(1) },
  ...{ questions: ['statements', 'evidence', 'spareTest', 'unmentioned'], carries: ['projectRules'] },
})
const ofWords = { ...slice, job: 'review-words', perspectives: ['words'], questions: ['statements', 'evidence', 'unmentioned'] } as const
const exercise = order({ job: 'exercise', perspectives: ['exercise'], carries: ['exercise'] })
const intent = order({
  ...{ job: 'review-intent', perspectives: ['intent'], questions: ['unmentioned'], carries: ['projectRules', 'intent'] },
})
const fit = order({ job: 'review-code', perspectives: ['code'], checklists: ['contract', 'data', 'security'] })
/** The three who read all of it at `thorough`, behind the Intent readers. */
const allOf = (own: Pick<ReaderPlan, 'items' | 'flows' | 'holds'>): readonly ReaderPlan[] => [
  { ...fit, ...own },
  order({ job: 'review-words', perspectives: ['words'], carries: ['words', 'messages'], ...own }),
  order({ job: 'review-proof', perspectives: ['proof'], carries: ['proof'], ...own }),
]

const flows = [['A', 'C'], ['A', 'C'], ['A', 'B', 'E'], ['B', 'E'], ['B', 'E'], ['D'], []]
const seven = flows.map((own, index) => item(index + 1, { flows: own }))
const three = [item(1), item(2), item(3)]
const onOne = three.map((one) => ({ ...one, flows: ['A'] }))
const ofThree = { items: ids(1, 2, 3), flows: [], holds: requirements(1, 2, 3) }
const askThree = { ...ofThree, asks: requirements(1, 2, 3), holds: [] }
/** No item is on more than one of these. */
const divided: readonly Partial<ReaderPlan>[] = [
  { items: ids(1, 2, 3), flows: ['A', 'C'], asks: requirements(1, 2, 3) },
  { items: ids(3, 4, 5), flows: ['B', 'E'], asks: requirements(4, 5), holds: requirements(3) },
  { items: ids(6, 7), flows: ['D'], asks: requirements(6, 7) },
]

test('each stage at each level gives the orders written down beforehand', () => {
  const single = { isOnePart: true, hasRemote: true } as const
  const outside = { changed: ['src/1.ts', 'setup.sh'] }
  const normal = { way: 'normal' } as const
  const whole = { stage: 'whole' } as const
  const used = { stage: 'exercise' } as const
  const noCommit = { isInCommit: false, changed: [], isOnePart: true } as const
  const cases: readonly (readonly [string, Partial<ReadersAsked>, readonly ReaderPlan[]])[] = [
    ['quick, an item', { way: 'quick', item: item(1, { tier: 'high' }), isOnePart: true }, []],
    ['quick, the whole', { way: 'quick', ...whole, items: three }, []],
    ['a plan', { kind: 'plan', item: words }, []],
    ['the last reading', { stage: 'final', items: three }, []],

    ['normal, code', { ...normal, item: item(1) }, [slice]],
    ['normal, 1,001 lines at the high tier', { ...normal, item: item(1, { tier: 'high' }), changedLines: 1001 }, [slice]],
    ['normal, words, with a remote', { ...normal, item: words, hasRemote: true }, [{ ...ofWords, carries: ['projectRules', 'disclosure'] }]],
    [
      'normal, both kinds, the only part, with a file nobody named',
      { ...normal, ...single, item: both, changed: [...both.paths, 'setup.sh'] },
      [
        {
          ...slice,
          ...{ perspectives: ['code', 'words'], flows: ['Buy'], files: ['setup.sh'] },
          questions: ['statements', 'evidence', 'spareTest', 'intent', 'unmentioned'],
          carries: ['projectRules', 'intent', 'disclosure', 'messages'],
        },
      ],
    ],
    ['normal, the whole of one part', { ...normal, ...whole, ...single, items: [both] }, []],
    [
      'normal, the whole of three',
      { ...normal, ...whole, items: three, hasRemote: true, changed: [...outside.changed, 'src/2.ts'] },
      [{ ...fit, ...ofThree, files: ['setup.sh'], questions: ['intent', 'unmentioned'], carries: ['projectRules', 'intent', 'messages'] }],
    ],
    ['normal, what that one left', { ...normal, ...whole, items: three, left: [{ job: 'review-code', item: 'S1', what: 'S1' }] }, []],
    ['normal, the exercise', { ...normal, ...used, item: item(1, { tier: 'high' }) }, []],
    [
      'normal, a result in no commit',
      { ...normal, ...whole, ...noCommit, items: [words] },
      [
        order({
          ...{ job: 'review-proof', perspectives: ['proof'], items: ids(1), holds: requirements(1) },
          ...{ questions: ['intent', 'unmentioned'], carries: ['projectRules', 'intent', 'proof'] },
        }),
      ],
    ],
    ['an item in no commit', { ...noCommit, item: words }, []],

    // Of 1,000 lines one reads all.
    ['thorough, 1,000 lines', { item: item(1), changedLines: 1000 }, [slice]],
    ['thorough, 1,001 lines', { item: item(1), changedLines: 1001 }, [slice, slice]],
    ['thorough, the high tier', { item: item(1, { tier: 'high' }), hasRemote: true }, [slice, slice]],
    ['thorough, a path of the data', { item: item(1), isHighByPath: true }, [slice, slice]],
    ['a part of a review on such a path', { kind: 'review', item: item(1, { tier: 'high' }), isHighByPath: true }, [slice]],
    ['a long part of a review', { kind: 'review', item: item(1), changedLines: 1001 }, [slice, slice]],
    [
      'thorough, the only part',
      { ...single, item: { ...both, tier: 'high' }, changedLines: 1001 },
      [
        {
          ...slice,
          ...{ perspectives: ['code', 'words'], flows: ['Buy'], carries: ['projectRules', 'words', 'messages'] },
          checklists: ['logic', 'contract', 'data', 'security', 'words'],
        },
        {
          ...slice,
          ...{ job: 'review-proof', perspectives: ['intent', 'proof'], flows: ['Buy'], carries: ['projectRules', 'intent', 'proof'] },
          checklists: [
            ...['logic', 'data', 'security', 'conformance', 'essential', 'practice'],
            ...['tests', 'operations', 'accessibility', 'sources', 'cost'],
          ],
          questions: ['statements', 'evidence', 'unmentioned'],
        },
      ],
    ],
    ['the exercise of it', { ...single, ...used, item: both }, [{ ...exercise, items: ids(1), flows: ['Buy'], holds: requirements(1) }]],
    ['the whole of it', { ...single, ...whole, items: [both] }, []],

    ['three on one flow', { ...whole, items: onOne }, [{ ...intent, ...askThree, flows: ['A'] }, ...allOf({ ...ofThree, flows: ['A'] })]],
    [
      'three on none, and a file nobody named',
      { ...whole, items: three, changed: [...outside.changed, 'src/3.ts'] },
      [{ ...intent, ...askThree, files: ['setup.sh'] }, ...allOf(ofThree)],
    ],
    [
      'such a file beside one flow',
      { ...whole, items: onOne, ...outside },
      [
        { ...intent, ...askThree, flows: ['A'] },
        { ...intent, files: ['setup.sh'] },
        ...allOf({ ...ofThree, flows: ['A'] }),
      ],
    ],
    [
      'seven on five flows',
      { ...whole, items: seven },
      [
        ...divided.map((one) => ({ ...intent, ...one })),
        ...allOf({ items: ids(1, 2, 3, 4, 5, 6, 7), flows: ['A', 'C', 'B', 'E', 'D'], holds: requirements(1, 2, 3, 4, 5, 6, 7) }),
      ],
    ],
    [
      'the exercise of these',
      { ...used, items: seven },
      divided.map(({ asks = [], holds = [], ...one }) => ({ ...exercise, ...one, holds: [...holds, ...asks] })),
    ],
    ['the exercise of three on none', { ...used, items: three }, [{ ...exercise, ...ofThree }]],
    [
      'the exercise after a fix, of a flow within another',
      { ...used, items: seven, item: item(8, { flows: ['C'] }) },
      [{ ...exercise, items: ids(8), flows: ['C'], holds: requirements(8) }],
    ],
    // It goes with the larger one all the same.
    [
      'a flow named before the one it lies on',
      { ...used, items: [item(1, { flows: ['C', 'A'] }), item(2, { flows: ['C', 'A'] }), item(3, { flows: ['A'] })] },
      [{ ...exercise, ...ofThree, flows: ['C', 'A'] }],
    ],
    [
      'what an Intent reader left',
      { ...whole, items: seven, left: [{ job: 'review-intent', item: 'S4', what: 'S4' }] },
      [{ ...intent, items: ids(4), asks: requirements(4) }],
    ],
    [
      'what the Code reader left',
      {
        ...{ ...whole, items: seven },
        left: [
          { job: 'review-code', item: 'S4', what: 'S4' },
          { job: 'review-code', item: null, what: 'src/6.ts' },
        ],
      },
      [{ ...fit, items: ids(4), files: ['src/6.ts'], holds: requirements(4) }],
    ],
    [
      'thorough, a result in no commit',
      { ...whole, ...noCommit, items: onOne.slice(0, 2) },
      [
        { ...intent, items: ids(1, 2), flows: ['A'], asks: requirements(1, 2) },
        ...allOf({ items: ids(1, 2), flows: ['A'], holds: requirements(1, 2) }).map((one) =>
          one.job === 'review-words' ? { ...one, carries: ['words'] as const } : one,
        ),
      ],
    ],
  ]
  for (const [name, given, orders] of cases) expect([name, ask(given)]).toEqual([name, orders])
})

test('an item is used by itself at the high tier and as the only part, and not for its length', () => {
  const cases: readonly (readonly [Partial<ReadersAsked>, boolean])[] = [
    [{ item: item(1, { tier: 'high' }) }, true],
    [{ item: item(1), isHighByPath: true }, true],
    [{ item: item(1), isOnePart: true }, true],
    [{ item: item(1), changedLines: 1001 }, false],
    [{ item: item(1, { tier: 'high' }), way: 'normal', isOnePart: true }, false],
  ]
  for (const [given, isUsed] of cases) expect([given, isUsedAlone(askedOf(given))]).toEqual([given, isUsed])
})

test('a work is one of one part whatever stages, repairs and things handed over its plan holds besides', () => {
  const row = (number: number, given: Partial<PlannedRequirement> = {}): PlannedRequirement => ({
    ...{ id: `REQ-${String(number)}`, statement: 'It holds.', source: 'sentence 1', proof: 'a test' },
    ...given,
  })
  const later = { number: 2, name: 'shop-2', state: 'planned', specification: null, preconditions: [] } as const
  const carriedTo = (holder: string) => row(2, { carried: { holder, ruling: 1 } })
  const cases: readonly (readonly [string, readonly PlannedItem[], readonly PlannedRequirement[], boolean])[] = [
    ['alone', [item(1)], [], true],
    ['beside a stage and one given up', [item(1), item(2, { stage: 'whole' }), item(3, { dropped: 'No.' })], [], true],
    ['beside another', [item(1), item(2)], [], false],
    ['beside a repair', [item(1), item(2)], [row(2, { source: 'derived: L-7' })], true],
    ['beside a repair the person asked for', [item(1), item(2)], [row(2, { source: 'sentence 1, derived: L-7' })], false],
    ['beside one the person does', [item(1), item(2)], [carriedTo('person')], true],
    ['beside one for a later session', [item(1), item(2)], [carriedTo('shop-2')], false],
    ['the one part cut of a review', [item(1, { stage: 'slice' }), item(2)], [], true],
    ['one of two', [item(1, { stage: 'slice' }), item(2, { stage: 'slice' })], [], false],
  ]
  for (const [name, items, rows, isOne] of cases) {
    const plan: Plan = { format: 1, sessions: [later], items, requirements: [row(1), ...rows] }
    expect([name, isOneOfOnePart(plan, item(1))]).toEqual([name, isOne])
  }
  expect([isStage({}), isStage({ stage: 'whole' })]).toEqual([false, true])
})
