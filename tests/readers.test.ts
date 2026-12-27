// Who reads what at each level and stage of the review, each order written down whole.
import { expect, test } from 'claude-code/testing'
import { isOneOfOnePart, isUsedAlone, planReaders, type ReaderPlan, type ReadersAsked } from '../mod/core/readers.ts'
import { jointsOf } from '../mod/core/pieces.ts'
import type { Plan, PlannedItem, PlannedRequirement, Work } from '../mod/core/records.ts'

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
  ...{ outside: [], isHighByPath: false, isInCommit: true, hasRemote: false, isOnePart: false },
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
  ...{ questions: ['statements', 'evidence', 'spareTest', 'shown', 'misuse', 'unmentioned'], carries: ['projectRules'] },
})
const ofWords = { ...slice, job: 'review-words', perspectives: ['words'], questions: ['statements', 'evidence', 'unmentioned'] } as const
/** The two readers of one item of code. */
const pair: readonly ReaderPlan[] = [
  { ...slice, questions: ['statements', 'evidence', 'spareTest', 'unmentioned'] },
  { ...slice, asks: [], holds: requirements(1), questions: ['shown', 'misuse', 'unmentioned'] },
]
/** The two of a work of one part at `thorough`: one checks all of it, and one makes one harm happen. */
const twoOfOne: readonly ReaderPlan[] = [
  order({
    ...{ job: 'review-proof', perspectives: ['code', 'words', 'intent', 'proof', 'exercise'], checklists: [], items: ids(1), asks: requirements(1) },
    ...{ questions: ['all'], carries: ['projectRules', 'intent', 'disclosure', 'messages'] },
  }),
  order({ job: 'review-proof', perspectives: [], checklists: [], items: ids(1), holds: requirements(1), questions: ['harm'], carries: ['intent'], harm: 'a wrong sum' }),
]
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

/** The same with the file `setup.sh` outside every item, in a project with a remote. */
const withOutside = (orders: readonly ReaderPlan[], checklists: readonly string[]): readonly ReaderPlan[] =>
  orders.map((one) =>
    one.job === 'review-code' ? { ...one, checklists, files: ['setup.sh'], carries: ['disclosure'] as const } : one,
  )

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
  const outside = { outside: ['setup.sh'], hasRemote: true } as const
  /** The Code reader's lists where a file of code stands outside every item. */
  const withLogic = ['logic', 'contract', 'data', 'security']
  const texts = [words, item(2, { paths: ['docs/b.md'] })]
  const ofTexts = { items: ids(1, 2), flows: [], holds: requirements(1, 2) }
  const normal = { way: 'simple' } as const
  const whole = { stage: 'whole' } as const
  const used = { stage: 'exercise' } as const
  const noCommit = { isInCommit: false, changed: [], isOnePart: true } as const
  const cases: readonly (readonly [string, Partial<ReadersAsked>, readonly ReaderPlan[]])[] = [
    ['quick, an item', { way: 'quick', item: item(1, { tier: 'high' }), isOnePart: true }, []],
    ['a plan', { kind: 'plan', item: words }, []],
    ['the last reading', { stage: 'final', items: three }, []],

    ['normal, code', { ...normal, item: item(1) }, [slice]],
    ['normal, 1,001 lines at the high tier', { ...normal, item: item(1, { tier: 'high' }), changedLines: 1001 }, [slice]],
    ['normal, words, with a remote', { ...normal, item: words, hasRemote: true }, [{ ...ofWords, carries: ['projectRules', 'disclosure'] }]],
    [
      'normal, both kinds, the only part',
      { ...normal, ...single, item: both },
      [
        {
          ...slice,
          ...{ job: 'review-proof', perspectives: ['code', 'words', 'exercise'], flows: ['Buy'] },
          questions: ['use', 'statements', 'evidence', 'spareTest', 'shown', 'misuse', 'intent', 'unmentioned'],
          carries: ['projectRules', 'intent', 'disclosure', 'messages'],
        },
      ],
    ],
    [
      'normal, the only part, of 1,500 lines',
      { ...normal, item: item(1), isOnePart: true, changedLines: 1500 },
      [
        {
          ...slice,
          ...{ job: 'review-proof', perspectives: ['code', 'exercise'], carries: ['projectRules', 'intent'] },
          questions: ['use', 'statements', 'evidence', 'spareTest', 'shown', 'misuse', 'intent', 'unmentioned'],
        },
      ],
    ],
    [
      'normal, the only part, of texts, which nobody uses but by reading',
      { ...normal, item: words, isOnePart: true },
      [{ ...ofWords, questions: ['statements', 'evidence', 'intent', 'unmentioned'], carries: ['projectRules', 'intent'] }],
    ],
    [
      'normal, the only part of a review',
      { ...normal, kind: 'review', item: item(1), isOnePart: true },
      [{ ...slice, questions: ['statements', 'evidence', 'spareTest', 'shown', 'misuse', 'intent', 'unmentioned'], carries: ['projectRules', 'intent'] }],
    ],
    ['normal, the whole of one part', { ...normal, ...whole, ...single, items: [both] }, []],
    [
      'normal, the whole of three',
      { ...normal, ...whole, items: three, hasRemote: true },
      [{ ...fit, ...ofThree, questions: ['ways', 'intent', 'unmentioned'], carries: ['projectRules', 'intent', 'messages'] }],
    ],
    [
      'normal, texts, one of them outside every item',
      { ...normal, ...whole, items: texts, ...outside, changed: ['docs/a.md', 'docs/b.md', 'c.md'], outside: ['c.md'] },
      [
        order({
          ...{ job: 'review-words', perspectives: ['words'], ...ofTexts, files: ['c.md'] },
          ...{ questions: ['ways', 'intent', 'unmentioned'], carries: ['projectRules', 'intent', 'disclosure', 'messages'] },
        }),
      ],
    ],
    [
      'normal, a text outside three of code',
      { ...normal, ...whole, items: three, outside: ['README.md'] },
      [
        {
          ...{ ...fit, ...ofThree, perspectives: ['code', 'words'], checklists: ['contract', 'data', 'security', 'words'] },
          ...{ files: ['README.md'], questions: ['ways', 'intent', 'unmentioned'], carries: ['projectRules', 'intent'] },
        },
      ],
    ],
    // The plan names a folder, or not every path that changed.
    [
      'a folder of texts',
      { ...normal, item: item(1, { paths: ['docs/'] }), changed: ['docs/a.md'] },
      [ofWords],
    ],
    [
      'a text beside the code the plan names',
      { ...normal, item: item(1), changed: ['src/1.ts', 'README.md'] },
      [{ ...slice, perspectives: ['code', 'words'] }],
    ],
    ['normal, what that one left', { ...normal, ...whole, items: three, left: [{ job: 'review-code', item: 'S1', what: 'S1' }] }, []],
    ['normal, the exercise of one item', { ...normal, ...used, item: item(1, { tier: 'high' }) }, []],
    ['normal, the exercise of the only part', { ...normal, ...used, items: [both], isOnePart: true }, []],
    ['normal, the exercise of the only part, in no commit', { ...normal, ...used, ...noCommit, items: [both] }, []],
    ['normal, the exercise of a review', { ...normal, ...used, kind: 'review', items: three }, []],
    [
      'normal, the exercise of seven on five flows, by one alone',
      { ...normal, ...used, items: seven },
      [{ ...exercise, items: ids(1, 2, 3, 4, 5, 6, 7), flows: ['A', 'C', 'B', 'E', 'D'], holds: requirements(1, 2, 3, 4, 5, 6, 7) }],
    ],
    [
      'normal, a result in no commit',
      { ...normal, ...whole, ...noCommit, items: [words] },
      [
        order({
          ...{ job: 'review-proof', perspectives: ['proof', 'words'], items: ids(1), holds: requirements(1) },
          ...{ questions: ['intent', 'unmentioned'], carries: ['projectRules', 'intent', 'proof'] },
        }),
      ],
    ],
    [
      'normal, a program in no commit',
      { ...normal, ...whole, ...noCommit, items: [item(1)] },
      [
        order({
          ...{ job: 'review-proof', perspectives: ['proof', 'words', 'exercise'], items: ids(1), holds: requirements(1) },
          ...{ questions: ['use', 'intent', 'unmentioned'], carries: ['projectRules', 'intent', 'proof'] },
        }),
      ],
    ],
    ['an item in no commit', { ...noCommit, item: words }, []],

    // Of 1,000 lines one reads all.
    ['thorough, 1,000 lines', { item: item(1), changedLines: 1000 }, [slice]],
    ['thorough, 1,001 lines', { item: item(1), changedLines: 1001 }, pair],
    ['thorough, texts of 1,001 lines', { item: words, changedLines: 1001 }, [ofWords, ofWords]],
    ['thorough, the high tier', { item: item(1, { tier: 'high' }), hasRemote: true }, pair.map((one) => ({ ...one, carries: ['projectRules', 'disclosure'] }))],
    ['thorough, a path of the data', { item: item(1), isHighByPath: true }, pair],
    ['a part of a review on such a path', { kind: 'review', item: item(1, { tier: 'high' }), isHighByPath: true }, [slice]],
    ['a long part of a review', { kind: 'review', item: item(1), changedLines: 1001 }, pair],
    [
      'thorough, the only part',
      { ...single, item: { ...both, tier: 'high' }, changedLines: 1001, harm: 'a wrong sum' },
      twoOfOne.map((one) => ({ ...one, flows: ['Buy'] })),
    ],
    ['thorough, the only part, of texts', { ...single, item: words, harm: 'a wrong sum' }, twoOfOne],
    ['thorough, the one part of a review', { ...single, kind: 'review', item: item(1), harm: 'a wrong sum' }, twoOfOne],
    ['no exercise of it', { ...single, ...used, item: both }, []],
    ['no exercise of it at the end', { ...single, ...used, items: [both] }, []],

    ['three on one flow', { ...whole, items: onOne }, [{ ...intent, ...askThree, flows: ['A'] }, ...allOf({ ...ofThree, flows: ['A'] })]],
    [
      'three on none, and a file outside them',
      { ...whole, items: three, ...outside },
      [{ ...intent, ...askThree, files: ['setup.sh'] }, ...withOutside(allOf(ofThree), withLogic)],
    ],
    [
      'such a file beside one flow',
      { ...whole, items: onOne, ...outside },
      [{ ...intent, ...askThree, flows: ['A'], files: ['setup.sh'] }, ...withOutside(allOf({ ...ofThree, flows: ['A'] }), withLogic)],
    ],
    [
      'such a file alone',
      { ...whole, ...outside, changed: ['setup.sh'] },
      [{ ...intent, files: ['setup.sh'] }, ...withOutside(allOf({ items: [], flows: [], holds: [] }), withLogic)],
    ],
    [
      'such a file beside the only part',
      { ...whole, ...single, ...outside, items: [item(1)] },
      [
        {
          ...{ ...fit, checklists: withLogic, items: ids(1), files: ['setup.sh'], holds: requirements(1) },
          ...{ questions: ['intent', 'unmentioned'], carries: ['projectRules', 'intent', 'disclosure', 'messages'] },
        },
      ],
    ],
    [
      'a text beside the only part, which is code',
      { ...whole, ...single, ...outside, items: [item(1)], outside: ['README.md'] },
      [
        order({
          ...{ job: 'review-words', perspectives: ['words'], items: ids(1), files: ['README.md'], holds: requirements(1) },
          ...{ questions: ['intent', 'unmentioned'], carries: ['projectRules', 'intent', 'disclosure', 'messages'] },
        }),
      ],
    ],
    [
      'texts alone',
      { ...whole, items: texts },
      [{ ...intent, ...ofTexts, asks: requirements(1, 2), holds: [] }, ...allOf(ofTexts).filter(({ job }) => job === 'review-words')],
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
      divided.map(({ asks = [], holds = [], ...one }) => ({ ...exercise, checklists: ['accessibility'], ...one, holds: [...holds, ...asks] })),
    ],
    [
      'the exercise after a fix, of a flow within another',
      { ...used, items: seven, item: item(8, { flows: ['C'] }) },
      [{ ...exercise, items: ids(8), flows: ['C'], holds: requirements(8) }],
    ],
    // It goes with the larger one all the same.
    [
      'a flow named before the one it lies on',
      { ...used, items: [item(1, { flows: ['C', 'A'] }), item(2, { flows: ['C', 'A'] }), item(3, { flows: ['A'] })] },
      [{ ...exercise, checklists: ['accessibility'], ...ofThree, flows: ['C', 'A'] }],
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
    ...(
      [
        ['S4', ['words']],
        ['messages.txt', ['words', 'messages']],
      ] as const
    ).map(
      ([what, carries]) =>
        [
          `the Words reader left ${what}`,
          { ...whole, items: seven, left: [{ job: 'review-words', item: 'S4', what }] },
          [order({ job: 'review-words', perspectives: ['words'], items: ids(4), holds: requirements(4), carries })],
        ] as const,
    ),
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
    [
      'thorough, an answer that names no file',
      { ...whole, ...noCommit, items: [item(1, { paths: [] })] },
      [
        { ...intent, items: ids(1), asks: requirements(1) },
        order({ job: 'review-words', perspectives: ['words'], items: ids(1), holds: requirements(1), carries: ['words'] }),
        order({ job: 'review-proof', perspectives: ['proof'], items: ids(1), holds: requirements(1), carries: ['proof'] }),
      ],
    ],
  ]
  for (const [name, given, orders] of cases) expect([name, ask(given)]).toEqual([name, orders])
})

test('from 6,500 lines on a work of several parts at thorough is read in pieces, and a line below that as before', () => {
  const items = [item(1, { flows: ['A'] }), item(2, { after: ['S1'] }), item(3, { flows: ['A', 'B'] }), item(4, { flows: ['B'], after: ['S2'] })]
  const changed = [...items.flatMap(({ paths }) => paths), 'setup.sh']
  const pathsOf = new Map(items.map(({ id, paths }) => [id, paths]))
  const linesOf = new Map([...items.flatMap(({ paths }) => paths).map((path) => [path, 1600] as const), ['setup.sh', 100] as const])
  const uncounted: Partial<ReadersAsked> = { stage: 'whole', items, changed, outside: ['setup.sh'], hasRemote: true, pathsOf, changedLines: 6500 }
  const large = { ...uncounted, linesOf }
  const pieces = [
    { items: ids(1, 3), files: ['src/1.ts', 'src/3.ts'] },
    { items: ids(4, 2), files: ['src/4.ts', 'src/2.ts', 'setup.sh'] },
  ]
  const of = (number: number, given: Partial<ReaderPlan>) =>
    order({ job: 'review-proof', perspectives: ['code', 'words', 'proof'], checklists: [], questions: ['piece'], piece: { number, count: 2 }, ...given })
  const first = of(1, { items: ids(1, 3), flows: ['A', 'B'], holds: requirements(1, 3), reads: pieces[0]?.files ?? [] })
  const beside = { files: ['setup.sh'], carries: ['disclosure'] } as const
  const second = of(2, { items: ids(2, 4), flows: ['B'], holds: requirements(2, 4), reads: pieces[1]?.files ?? [], ...beside })
  const all = { items: ids(1, 2, 3, 4), flows: ['A', 'B'], holds: requirements(1, 2, 3, 4), reads: changed, checklists: [] }
  const across = (given: Partial<ReaderPlan>) => order({ job: 'review-proof', perspectives: [], ...all, ...given })
  const flowsMet = [{ kind: 'flow', name: 'B', items: ids(3, 4) }] as const
  const joints = across({ questions: ['joints'], cut: { pieces, areRead: false, joints: [...flowsMet, { kind: 'wait', name: 'S2', items: ids(1) }] } })
  const request = order({
    ...{ job: 'review-intent', perspectives: ['intent'], ...all, asks: requirements(1, 2, 3, 4), holds: [] },
    ...{ questions: ['request'], carries: ['projectRules', 'intent', 'messages'] },
  })
  const followers = [across({ questions: ['record'] }), across({ questions: ['path'], flows: ['A'] }), request]
  expect(ask(large)).toEqual([first, second, joints, ...followers])

  const today = ask({ ...large, linesOf: new Map([...linesOf, ['setup.sh', 99]]) })
  expect(today.map(({ job }) => job)).toEqual(['review-intent', 'review-intent', 'review-intent', 'review-code', 'review-words', 'review-proof'])
  // The end asks without the lines of each file.
  expect(ask(uncounted)).toEqual(today)
  // One item that alone changed lines gives no two pieces, and neither `simple` nor a result in no commit is cut.
  expect(ask({ ...large, linesOf: new Map([...linesOf.keys()].map((path) => [path, path === 'src/1.ts' ? 9000 : 0])) })).toEqual(today)
  for (const given of [{ way: 'simple' }, { isInCommit: false }] as const) expect(ask({ ...large, ...given })).toEqual(ask({ ...uncounted, ...given }))
  // What another branch brought is in no order.
  expect(ask({ ...large, changed: [...changed, 'theirs.ts'] })).toEqual(ask(large))

  // The parts of a review are pieces that somebody has read, and what none of them holds makes pieces for readers of their own.
  const parts = items.map(({ id, paths }) => ({ items: [id], files: paths }))
  const joined = { areRead: true, joints: jointsOf(parts, { items, pathsOf }) }
  expect(ask({ ...large, kind: 'review', outside: [] })).toEqual([across({ questions: ['joints'], cut: { pieces: parts, ...joined } }), ...followers])
  const fifth = of(5, { piece: { number: 5, count: 5 }, reads: ['setup.sh'], ...beside })
  const five = [...parts, { items: [], files: ['setup.sh'] }]
  expect(ask({ ...large, kind: 'review' })).toEqual([fifth, across({ questions: ['joints'], cut: { pieces: five, ...joined } }), ...followers])

  // What one left goes to one more of the same, of a piece by what its order held, whatever the cut is by now.
  const rest = (index: number, reads: readonly string[], left: ReadersAsked['left'], more: Partial<ReadersAsked> = {}) =>
    ask({ ...large, left, leftBy: { index, count: 6, reads }, ...more })
  const byProof = (one: string | null, what: string) => [{ job: 'review-proof', item: one, what }] as const
  const ofFour = { items: ids(4), holds: requirements(4), files: [] }
  expect(rest(1, second.reads ?? [], byProof('S4', 'S4'))).toEqual([{ ...second, ...ofFour }])
  const undone = { pathsOf: new Map([...pathsOf].filter(([id]) => id !== 'S1')) }
  expect(rest(1, second.reads ?? [], byProof('S4', 'S4'), undone)).toEqual([{ ...second, ...ofFour }])
  expect(rest(2, changed, byProof('S4', 'S4'))).toEqual([{ ...joints, ...ofFour }])
  const ofReview = { kind: 'review', leftBy: { index: 0, count: 5, reads: ['setup.sh'] } } as const
  expect(rest(0, [], byProof(null, 'setup.sh'), ofReview)).toEqual([{ ...fifth, items: [], holds: [] }])
  // Its order says that it read a piece, though by now one item alone is left. One that went out while the work was small
  // had none of a large one.
  const single = { ...undone, linesOf: new Map([['src/4.ts', 9000]]) }
  expect(rest(1, ['src/4.ts'], byProof('S4', 'S4'), single)).toEqual([{ ...second, ...ofFour, flows: ['B'], reads: ['src/4.ts'], carries: [] }])
  const older = ask({ ...large, left: byProof('S4', 'S4') })
  expect(older).toEqual(ask({ ...uncounted, left: byProof('S4', 'S4') }))
  expect(older.map(({ job, checklists, questions }) => [job, checklists, questions])).toEqual([['review-proof', null, []]])
  expect(rest(5, changed, [{ job: 'review-intent', item: 'S2', what: 'S2' }])).toEqual([
    { ...request, items: ids(2), asks: requirements(2), carries: ['projectRules', 'intent'] },
  ])
})

test('a piece whose files a first item made empty names each later item that filled one, with its flows and requirements', () => {
  const forms = ['src/form-2.ts', 'src/form-3.ts']
  const items = [item(1, { paths: forms }), item(2, { flows: ['Buy'] }), item(3, { flows: ['Send back'] }), item(4)]
  const pathsOf = new Map([['S1', forms], ['S2', ['src/2.ts', 'src/form-2.ts']], ['S3', ['src/3.ts', 'src/form-3.ts']], ['S4', ['src/4.ts']]])
  const linesOf = new Map([['src/form-2.ts', 3000], ['src/form-3.ts', 3000], ['src/2.ts', 2000], ['src/3.ts', 2000], ['src/4.ts', 2000]])
  const [first, ...others] = ask({ stage: 'whole', items, changed: [...linesOf.keys()], pathsOf, linesOf }).filter(({ piece }) => piece !== undefined)
  expect(first).toMatchObject({ reads: forms, items: ids(1, 2, 3), flows: ['Buy', 'Send back'], holds: requirements(1, 2, 3) })
  expect(others.map((one) => one.items)).toEqual([ids(2, 3, 4)])
})

test('an item is used by itself at the high tier, and not as the only part or for its length', () => {
  const cases: readonly (readonly [Partial<ReadersAsked>, boolean])[] = [
    [{ item: item(1, { tier: 'high' }) }, true],
    [{ item: item(1), isHighByPath: true }, true],
    [{ item: item(1, { tier: 'high' }), isOnePart: true }, false],
    [{ item: item(1), changedLines: 1001 }, false],
    [{ item: item(1, { tier: 'high' }), way: 'simple' }, false],
  ]
  for (const [given, isUsed] of cases) expect([given, isUsedAlone(askedOf(given))]).toEqual([given, isUsed])
})

test('a work is one of one part whatever stages, repairs and things handed over its plan holds besides', () => {
  const row = (number: number, given: Partial<PlannedRequirement> = {}): PlannedRequirement => ({
    ...{ id: `REQ-${String(number)}`, statement: 'It holds.', source: 'sentence 1', proof: 'a test', kind: 'test' },
    ...given,
  })
  const later = { number: 2, name: 'shop-2', state: 'planned', specification: null, preconditions: [] } as const
  const carriedTo = (holder: string) => row(2, { carried: { holder, ruling: 1 } })
  /** What `review` cut the part S2 as, and the item of its repair, on the same file. */
  const cutFrom2 = (number: number) => item(number, { stage: 'slice', paths: ['src/2.ts'] })
  const onSame = item(1, { paths: ['src/2.ts'] })
  const ofTwo = item(2, { paths: ['src/2.ts', 'src/4.ts'] })
  const cutFrom4 = item(4, { stage: 'slice', paths: ['src/4.ts'] })
  const cases: readonly (readonly [string, readonly PlannedItem[], readonly PlannedRequirement[], boolean, Work['kind']?])[] = [
    ['alone', [item(1)], [], true],
    ['beside a stage and one given up', [item(1), item(2, { stage: 'whole' }), item(3, { dropped: 'No.' })], [], true],
    ['beside another', [item(1), item(2)], [], false],
    ['beside drafts, which go into no commit', [item(1), item(2, { paths: ['/data/shop/design/look'] })], [], true],
    ['drafts beside what is built', [item(1, { paths: ['/data/shop/design/look'] }), item(2)], [], false],
    ['drafts alone', [item(1, { paths: ['/data/shop/design/look'] })], [], true],
    ['beside a repair', [item(1), item(2)], [row(2, { source: 'derived: L-7' })], true],
    ['beside a repair the person asked for', [item(1), item(2)], [row(2, { source: 'sentence 1, derived: L-7' })], false],
    ['beside one the person does', [item(1), item(2)], [carriedTo('person')], true],
    ['beside one for a later session', [item(1), item(2)], [carriedTo('shop-2')], false],
    ['the one part cut of a review', [item(2), cutFrom2(1)], [], true, 'review'],
    ['the one part cut of a review, planned without a path', [item(2, { paths: [] }), cutFrom2(1)], [], true, 'review'],
    ['one of two', [item(3), item(2), cutFrom2(1)], [], false, 'review'],
    ['the repair of what a review found', [item(2), cutFrom2(3), onSame], [], true],
    ['the repair, where two parts hold the files of one item', [ofTwo, cutFrom2(3), cutFrom4, onSame], [], true],
    ['the repair, where one of its files is in no part', [ofTwo, cutFrom2(3), onSame], [], false],
  ]
  for (const [name, items, rows, isOne, kind = 'build'] of cases) {
    const plan: Plan = { format: 1, sessions: [later], items, requirements: [row(1), ...rows] }
    expect([name, isOneOfOnePart(plan, item(1), kind)]).toEqual([name, isOne])
  }
})
