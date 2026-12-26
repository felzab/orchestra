// Whoever reads can open and see what they read: by the kind of the files, whether a person sees the change, and the level.
import type { EngineInterface } from 'claude-code'
import { expect, test } from 'claude-code/testing'
import { toCome } from '../mod/core/forecast.ts'
import { guidePages } from '../mod/core/pages.ts'
import { planReaders, type ReaderPlan, type ReadersAsked } from '../mod/core/readers.ts'
import type { Helper, PlannedItem, Session } from '../mod/core/records.ts'
import type { OrderFacts } from '../mod/core/types.ts'
import { appliesRule } from '../mod/io/checklists.ts'
import { readerParts } from '../mod/ops/review-parts.ts'
import { readerTexts } from '../mod/text/review-orders.ts'
import { makeCaller, recorded } from './caller.ts'

const text = ['md', 'mdx', 'txt', 'rst', 'adoc', 'doc', 'docx', 'docm', 'odt', 'pdf', 'ppt', 'pptx', 'pptm', 'odp'].map((ending) => `"!**/*.${ending}"`)
const code = `["**", ${text.join(', ')}]`
const noPage = '["**", "!**/*.md"]'
/** The headers of the checklists as the plugin ships them. */
const headers: Readonly<Record<string, readonly [string, string]>> = {
  accessibility: ['declared', 'proof, exercise'],
  conformance: ['always', 'intent'],
  contract: [noPage, 'code'],
  cost: ['declared', 'proof'],
  data: ['always', 'code'],
  essential: ['always', 'intent'],
  logic: [code, 'code'],
  operations: [code, 'proof'],
  practice: ['always', 'intent'],
  security: [noPage, 'code'],
  sources: ['research', 'proof'],
  tests: [code, 'proof'],
  visual: ['face', 'exercise'],
  words: ['always', 'words'],
}
const files = Object.fromEntries(
  Object.entries(headers).map(([name, [applies, perspective]]) => [
    `/plugin/checklists/${name}.md`,
    `---\napplies: ${applies}\nperspective: [${perspective}]\n---\n\n1. Is it so?\n`,
  ]),
)
const engine = makeCaller({ files: { ...files, '/work/work.json': JSON.stringify(recorded) } })
const $ = { ...engine.$, plugin: { root: '/plugin' } } as unknown as EngineInterface

const item = (paths: readonly string[], given: Partial<PlannedItem> = {}): PlannedItem => ({
  ...{ id: 'S1', title: 'A part', paths, requirements: ['REQ-1'], premises: [] },
  ...given,
})
const nameOf = (path: string): string => path.replace(/^.*\/|\.md$/g, '')

type Given = Partial<ReadersAsked> & { readonly item: PlannedItem }

/** Each reader as its job, its checklists and its pages, but for `method`, which everybody gets. */
async function whoReads({ item: one, ...given }: Given): Promise<readonly string[]> {
  const { stage = 'slice', changed: read = one.paths } = given
  const orders = planReaders({
    ...{ stage, way: 'simple', kind: 'build', items: [one], item: stage === 'slice' ? one : null, changed: read },
    ...{ outside: [], changedLines: 10, isHighByPath: false, isInCommit: true, hasRemote: false, isOnePart: false, left: [] },
    ...given,
  })
  return Promise.all(
    orders.map(async ({ job, perspectives, checklists }) => {
      const facts = { item: one, job, work: recorded, paths: read, isFace: one.face === true, perspectives }
      const lists = (await appliesRule($).files({ ...facts, ...(checklists === null ? {} : { checklists }) })).items
      const pages = guidePages('/plugin', { job, paths: read, isPlanSession: false, stage, checklists: lists })
      const [held, known] = [lists, pages.filter((page) => !page.endsWith('/method.md'))].map((all) => all.map(nameOf).join(' '))
      return `${job}: ${held ?? ''} | ${known ?? ''}`
    }),
  )
}

const face = { face: true }
const forCode = 'contract data logic security'

test('each kind of file goes to somebody who can open it, and what a person sees to somebody who can look', async () => {
  const cases: readonly (readonly [string, Given, readonly string[]])[] = [
    // As it was before.
    ['code', { item: item(['a.ts']) }, [`review-code: ${forCode} | code`]],
    ['a text', { item: item(['a.md']) }, ['review-words: words | writing']],
    ['both', { item: item(['a.ts', 'a.md']) }, [`review-code: ${forCode} words | code writing`]],

    // At each level somebody with a shell looks at it before it lands, but for the one part at `thorough`, which another one uses.
    ['code a person sees, thorough', { item: item(['a.ts'], face), way: 'thorough' }, [`review-proof: accessibility ${forCode} visual words | traps code`]],
    [
      'the only part, thorough, code a person sees',
      { item: item(['a.ts'], face), way: 'thorough', isOnePart: true },
      [
        `review-code: ${forCode} words | code`,
        'review-proof: conformance data essential logic operations practice security tests | traps',
      ],
    ],
    ['a page', { item: item(['a.html'], face) }, [`review-proof: accessibility ${forCode} visual words | traps code`]],
    ['a text shown as a page', { item: item(['a.md'], face) }, ['review-proof: accessibility visual words | traps writing']],
    [
      'a page and a text',
      { item: item(['a.html', 'a.md'], face) },
      [`review-proof: accessibility ${forCode} visual words | traps code writing`],
    ],
    ['a poster', { item: item(['a.pdf'], face) }, ['review-proof: accessibility visual words | traps writing']],

    // `Read` gives a range of a long PDF only with a program that may be missing.
    ...['pdf', 'doc', 'docx', 'docm', 'odt', 'ppt', 'pptx', 'pptm', 'odp'].map(
      (ending) => [ending, { item: item([`a.${ending}`]) }, ['review-proof: words | traps writing']] as const,
    ),
    ...['xls', 'xlsx', 'xlsm', 'ods'].map(
      (ending) => [ending, { item: item([`a.${ending}`]) }, [`review-proof: ${forCode} | traps code`]] as const,
    ),
    [
      'a script and its report in Word',
      { item: item(['a.py', 'a.docx']) },
      [`review-proof: ${forCode} words | traps code writing`],
    ],
    // The plan names a folder, and what changed in it is known by now.
    ['a Word file in a folder', { item: item(['docs']), changed: ['docs/a.docx'] }, ['review-proof: words | traps writing']],

    [
      'the only part, thorough, a Word file',
      { item: item(['a.docx']), way: 'thorough', isOnePart: true },
      ['review-proof: contract data security words | traps writing', 'review-proof: conformance data essential practice security | traps'],
    ],
    [
      'the only part, thorough, code',
      { item: item(['a.ts']), way: 'thorough', isOnePart: true },
      [
        `review-code: ${forCode} words | code`,
        'review-proof: conformance data essential logic operations practice security tests | traps',
      ],
    ],
    [
      'the whole, thorough, a workbook',
      { item: item(['a.xlsx']), way: 'thorough', stage: 'whole' },
      [
        'review-intent: conformance essential practice | goals',
        // Whoever reads how the books fit can open them, and no reader of tests goes out where there are none.
        'review-proof: contract data operations security | traps code',
        'review-proof: words | traps writing',
      ],
    ],
    [
      'the whole, thorough, texts',
      { item: item(['a.md']), way: 'thorough', stage: 'whole' },
      ['review-intent: conformance essential practice | goals', 'review-words: words | writing'],
    ],
    [
      'the whole used, thorough, of a page',
      { item: item(['a.html'], face), way: 'thorough', stage: 'exercise' },
      ['exercise: accessibility | traps'],
    ],
    [
      'the whole, thorough, a workbook outside the code',
      { item: item(['a.ts']), way: 'thorough', stage: 'whole', changed: ['a.ts', 'a.xlsx'], outside: ['a.xlsx'] },
      [
        'review-intent: conformance essential practice | goals',
        `review-proof: ${forCode} | traps code`,
        'review-proof: words | traps writing',
        'review-proof: operations tests | traps',
      ],
    ],
    // Its report is a part of it.
    [
      'a workbook in no commit',
      { item: item(['a.xlsx']), stage: 'whole', isInCommit: false, changed: ['/r/S1.1.md', 'a.xlsx'] },
      ['review-proof: operations tests words | traps writing'],
    ],
    [
      'a page in no commit',
      { item: item(['a.html'], face), stage: 'whole', isInCommit: false, changed: ['/r/S1.1.md', 'a.html'] },
      ['review-proof: accessibility operations tests visual words | traps writing'],
    ],
    [
      'what either of these two left',
      { item: item(['a.xlsx']), way: 'thorough', stage: 'whole', left: [{ job: 'review-proof', item: 'S1', what: 'S1' }] },
      ['review-proof: contract data operations security words | traps code writing'],
    ],
    [
      'the whole, simple, a workbook among code',
      { item: item(['a.ts', 'a.xlsx']), stage: 'whole' },
      ['review-proof: contract data security | traps code'],
    ],
    ['the whole, simple, a Word file', { item: item(['a.docx']), stage: 'whole' }, ['review-proof: words | traps writing']],
    [
      'the whole, simple, a Word file outside the code',
      { item: item(['a.ts', 'a.docx']), stage: 'whole', outside: ['a.docx'] },
      ['review-proof: contract data security words | traps code writing'],
    ],
  ]
  for (const [name, given, readers] of cases) expect([name, await whoReads(given)]).toEqual([name, readers])
})

test('the order of one who stands in for a reader names the pages it holds the change against and what nobody read', async () => {
  const [part] = readerParts($)
  const one = item(['a.ts', 'a.docx'])
  const orderAt = async (given: Pick<ReaderPlan, 'perspectives'> & Partial<ReaderPlan>, stage: 'slice' | 'whole') => {
    const none = { checklists: null, items: ['S1'], flows: [], files: [], asks: [], holds: [], questions: [], carries: [] }
    const reader: ReaderPlan = { job: 'review-proof', ...none, ...given }
    const reading = { stage, number: 1, commit: 'c1', folder: '/cache/slice-1', tree: '/tree', paths: one.paths, reader }
    const facts = { item: one, job: reader.job, folder: '/work', scope: { place: { workspace: '/shop' } }, reading }
    return (await part?.text(facts as unknown as OrderFacts)) ?? ''
  }
  const pages = (...names: readonly string[]) => readerTexts.pages(names.map((name) => `/plugin/guide/${name}.md`))
  expect(await orderAt({ perspectives: ['code', 'words'] }, 'slice')).toContain(pages('code', 'writing'))
  expect(await orderAt({ perspectives: ['intent', 'proof'] }, 'slice')).not.toContain(pages('code', 'writing'))
  expect(await orderAt({ perspectives: ['words'] }, 'whole')).toContain(readerTexts.unreadItems(['S1']))
  expect(await orderAt({ perspectives: ['proof'] }, 'whole')).not.toContain(readerTexts.unreadItems(['S1']))
})

test('the reader who opened what the plan foretold as code is counted as the one, and not in place of another', () => {
  const agent = (job: string): Helper => ({
    ...{ name: `S1-${job.toUpperCase()}`, session: 'shop-1', state: 'reported', report: 'a.md', item: 'S1', job },
  })
  const jobsOf = (way: Session['way'], given: Partial<PlannedItem>, ...jobs: readonly string[]) =>
    toCome({
      ...{ kind: 'build', plan: { format: 1, sessions: [], items: [item(['docs'], { requirements: [], ...given })] } },
      ...{ session: { name: 'shop-1', way, branch: 'shop-1', stages: [] }, helpers: jobs.map(agent) },
    })?.map(({ job }) => job)
  expect(jobsOf('simple', {}, 'build', 'review-proof')).toEqual([])
  expect(jobsOf('thorough', {}, 'build', 'review-proof')).toEqual(['review-code', 'exercise'])
  // Read at `simple`, landed, and the level raised since.
  expect(jobsOf('thorough', { landed: '0a1b2c3' }, 'build', 'review-proof')).toEqual([])
})
