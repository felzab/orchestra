import type { EngineInterface } from 'claude-code'
import { expect, test } from 'claude-code/testing'
import type { ChecklistRule } from '../mod/core/types.ts'
import { appliesRule, checklistsOf, dataPaths } from '../mod/io/checklists.ts'
import { makeCaller, recorded } from './caller.ts'

const root = '/plugin'
const plugin = `${root}/checklists`
const project = '/shop/.claude/orchestra/checklists'

/** A checklist whose header holds these lines. */
const checklist = (...header: readonly string[]): string =>
  ['---', ...header, 'perspective: [code]', '---', '', '# A checklist', ''].join('\n')

/** The checklists of an order on this path, or on none, by the first rule over these files and by the rules given besides. */
async function namedFor(
  files: Readonly<Record<string, string>>,
  path: string | null,
  ...more: readonly ChecklistRule[]
): Promise<readonly string[]> {
  const { $ } = makeCaller({ files })
  const rule = appliesRule({ ...$, plugin: { root } } as unknown as EngineInterface)
  return (await checklistsOf([rule, ...more], { item: itemOn(path), job: 'build', work: recorded })).items
}

const itemOn = (path: string | null) => ({
  ...{ id: 'S1', title: 'The till', paths: path === null ? [] : [path], requirements: [], premises: [] },
})

test('each form in which YAML writes a glob or a list of them reads alike, past a comment and a byte-order mark', async () => {
  const block = [
    'applies:',
    '  - src/** # code',
    "  - '!src/**/*.md'  # but no page",
    '  - "!**/*.txt"',
    'later:',
    '  - docs/**',
  ]
  const forms = {
    [`${plugin}/block.md`]: checklist(...block).replaceAll('\n', '\r\n'),
    [`${plugin}/flow.md`]: checklist(`applies: [ src/** , "docs/**", 'it''s/**', !**/*.md ] # code alone`),
    [`${plugin}/one.md`]: checklist('applies: src/**'),
    [`${plugin}/quoted.md`]: `\uFEFF${checklist('applies: "src/**" # code alone')}`,
  }
  for (const [path, names] of [
    ['src/a.ts', ['block', 'flow', 'one', 'quoted']],
    ['src/a.md', ['one', 'quoted']],
    ['src/a.txt', ['flow', 'one', 'quoted']],
    ['docs/a.ts', ['flow']],
    ["it's/a.ts", ['flow']],
    [null, []],
  ] as const) {
    expect([path, await namedFor(forms, path)]).toEqual([path, names.map((name) => `${plugin}/${name}.md`)])
  }
})

// Who reads by what

/** The plugin's fifteen, each with who carries it and what its `applies` reads. */
const shipped = {
  accessibility: ['declared', 'proof, exercise'],
  contract: ['always', 'code'],
  conformance: ['always', 'intent'],
  cost: ['declared', 'proof'],
  data: ['"always" # a word', 'code'],
  essential: ['always', 'intent, plan'],
  estimate: ['on-request', 'plan'],
  logic: ['["**", "!**/*.md"]', 'code'],
  operations: ['always', 'proof'],
  practice: ['always', 'intent'],
  security: ['always', 'code'],
  sources: ['research', 'proof'],
  tests: ['always', 'proof'],
  visual: ['face', 'exercise'],
  words: ['["**/*.md"]', 'words, plan'],
}
const headed = (applies: string, more = '', body = ''): string => `---\napplies: ${applies}\n${more}---\n\n# It\n${body}`
const files = {
  ...Object.fromEntries(
    Object.entries(shipped).map(([name, [applies = '', readers = '']]) => [
      `${plugin}/${name}.md`,
      headed(applies, `perspective: [${readers}]\n`, '\n1. Does it hold?\n'),
    ]),
  ),
  // It declares the plugin's own, whose items stay, and has no reader to name.
  [`${project}/cost.md`]: headed('["src/hot/**"]'),
  [`${project}/copy.md`]: headed('always', 'perspective: [words]\n'),
  [`${project}/brand.md`]: headed('face', 'perspective: [exercise]\n'),
  // None of these names a reader that is known.
  [`${project}/bare.md`]: '# No header\n\napplies: always\nperspective: [code]\n',
  [`${project}/nobody.md`]: headed('["docs/**"]'),
  [`${project}/typo.md`]: headed('always', 'perspective: [code, wrods]\n'),
  [`${project}/notes.txt`]: headed('always', 'perspective: [code]\n'),
}

/** The checklists of an order, the plugin's by their names and the project's as `own/<name>`. */
async function heldBy(given: Partial<Parameters<ChecklistRule['files']>[0]>, more: Readonly<Record<string, string>> = {}) {
  const { $ } = makeCaller({ files: { ...files, ...more } })
  const rule = appliesRule({ ...$, plugin: { root } } as unknown as EngineInterface)
  const paths = ['src/a.ts', 'docs/a.md', 'src/hot/b.ts']
  const item = { ...itemOn(null), paths }
  const { items } = await rule.files({ item, job: 'review-code', work: recorded, ...given })
  return items.map((path) => path.replace(`${plugin}/`, '').replace(`${project}/`, 'own/').replace('.md', ''))
}

test('an order names the checklists of its reader that hold for what is read, and one that builds those of its paths', async () => {
  const face = { isFace: true }
  const seen = { ...itemOn('src/a.ts'), paths: ['src/a.ts', 'docs/a.md', 'src/hot/b.ts'], face: true }
  const research = { work: { ...recorded, kind: 'research' as const } }
  for (const [given, names] of [
    [{ job: 'review-code' }, ['contract', 'data', 'logic', 'security']],
    [{ job: 'review-words' }, ['words', 'own/copy']],
    [{ job: 'review-intent' }, ['conformance', 'essential', 'practice']],
    [{ job: 'review-proof' }, ['cost', 'operations', 'tests']],
    [{ job: 'exercise' }, []],
    [{ job: 'read-plan', checklists: ['essential'] }, ['essential']],
    [{ job: 'read-plan', checklists: ['estimate'], paths: [] }, ['estimate']],
    [{ job: 'read-plan', paths: [] }, ['words']],
    // Neither a word nor a missing reader matters to one that builds.
    [{ job: 'build' }, ['cost', 'logic', 'words', 'own/nobody']],
    // It holds the list by which a look is judged, and no other of a word.
    [{ job: 'build', item: seen }, ['cost', 'logic', 'visual', 'words', 'own/brand', 'own/nobody']],
    [{ job: 'fix', item: seen }, ['cost', 'logic', 'visual', 'words', 'own/brand', 'own/nobody']],
    [{ job: 'measure', item: seen }, ['cost', 'logic', 'words', 'own/nobody']],
    [{ job: 'review-proof', paths: ['src/a.ts'] }, ['operations', 'tests']],
    [{ job: 'review-proof', ...research, paths: ['a.md'] }, ['operations', 'sources', 'tests']],
    [{ job: 'exercise', ...face }, ['accessibility', 'visual', 'own/brand']],
    // A reader's plan says whose lists it holds.
    [{ perspectives: ['code', 'words'] }, ['contract', 'data', 'logic', 'security', 'words', 'own/copy']],
    // Whoever judges a look holds what is asked of whoever uses the result, also where the project declares nothing.
    [
      { perspectives: ['code', 'exercise'], ...face },
      ['accessibility', 'contract', 'data', 'logic', 'security', 'visual', 'own/brand'],
    ],
    // One it names stands whoever carries it, where it applies, and beside these the project's own that no plan can know.
    [
      { job: 'review-proof', perspectives: ['proof', 'words'], checklists: ['logic', 'cost', 'visual'] },
      ['cost', 'logic', 'own/copy'],
    ],
  ] as const) {
    expect([given, await heldBy(given)]).toEqual([given, [...names]])
  }
})

test("a project's file narrows data to its globs for every job, and one with items takes the place of the plugin's", async () => {
  const data = { [`${project}/data.md`]: headed('["src/**", "!src/gen/**"]') }
  for (const job of ['review-code', 'build']) {
    const holds = async (path: string) => (await heldBy({ job, paths: [path], item: itemOn(path) }, data)).includes('data')
    expect([job, await holds('src/a.ts'), await holds('src/gen/a.ts')]).toEqual([job, true, false])
  }
  const items = '\n1. How long does it take?\n'
  const cost = { [`${project}/cost.md`]: headed('["src/hot/**"]', '', items) }
  expect(await heldBy({ job: 'review-proof' }, cost)).toEqual(['own/cost', 'operations', 'tests'])
  // A mistake in it, or a reader it names, takes the plugin's from nobody, and its items stand all the same.
  for (const applies of ['["src/**/*.{ts,tsx}", "db/**"]', '["!src/gen/**"]', 'declared', 'nowhere']) {
    const broken = { [`${project}/data.md`]: headed(applies, 'perspective: [words]\n', items) }
    expect([applies, await heldBy({}, broken)]).toEqual([applies, ['contract', 'own/data', 'logic', 'security']])
  }
})

test("a list of the project's own under a name of the plugin's is held where that name is, by its own reader alone", async () => {
  const own = (reader: string) => ({ [`${project}/security.md`]: headed('always', `perspective: [${reader}]\n`) })
  const names = ['contract', 'security']
  expect(await heldBy({ checklists: names }, own('code'))).toEqual(['contract', 'security', 'own/security'])
  expect(await heldBy({ checklists: names }, own('words'))).toEqual(['contract', 'security'])
  expect(await heldBy({ checklists: ['contract'] }, own('code'))).toEqual(['contract'])
})

test("the paths of stored data are those that the globs of the project's own list name, and none without it", async () => {
  const paths = ['src/a.ts', 'src/gen/a.ts', 'docs/a.md']
  for (const [applies, named] of [
    ['["src/**", "!src/gen/**"]', ['src/a.ts']],
    ['always', []],
    [null, []],
  ] as const) {
    const own: Record<string, string> = applies === null ? {} : { [`${project}/data.md`]: headed(applies) }
    const { $ } = makeCaller({ files: { ...files, ...own } })
    const found = await dataPaths({ ...$, plugin: { root } } as unknown as EngineInterface, '/shop', paths)
    expect([applies, found]).toEqual([applies, { items: named, unreadable: [] }])
  }
})

test("an order names each checklist once: the plugin's, the project's, and then those another rule adds", async () => {
  const both = {
    [`${project}/a.md`]: checklist('applies: ["**"]'),
    [`${plugin}/b.md`]: checklist('applies: ["**"]'),
  }
  const items = [`${plugin}/proof.md`, `${project}/a.md`]
  const planted: ChecklistRule = { name: 'planted', files: () => Promise.resolve({ items, unreadable: [] }) }
  expect(await namedFor(both, 'src/a.ts', planted)).toEqual([
    `${plugin}/b.md`,
    `${project}/a.md`,
    `${plugin}/proof.md`,
  ])
})
