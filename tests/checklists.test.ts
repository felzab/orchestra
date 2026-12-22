import type { EngineInterface } from 'claude-code'
import { expect, test } from 'claude-code/testing'
import type { ChecklistRule } from '../mod/core/types.ts'
import { appliesRule, checklistsOf } from '../mod/io/checklists.ts'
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
  const item = { id: 'S1', title: 'The till', paths: path === null ? [] : [path], requirements: [], premises: [] }
  return (await checklistsOf([rule, ...more], { item, job: 'build', work: recorded })).items
}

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

test('a checklist whose applies reads a word, or that has no header, is named for no path', async () => {
  const files = {
    [`${plugin}/words.md`]: checklist('applies: always'),
    [`${plugin}/quoted.md`]: checklist('applies: "always" # a word'),
    [`${plugin}/bare.md`]: '# No header\n\napplies: ["**"]\n',
    [`${plugin}/notes.txt`]: checklist('applies: ["**"]'),
  }
  for (const path of ['src/a.ts', 'always']) expect(await namedFor(files, path)).toEqual([])
})

test("an order names each checklist once: the plugin's, the project's, and then those another rule adds", async () => {
  const files = {
    [`${project}/a.md`]: checklist('applies: ["**"]'),
    [`${plugin}/b.md`]: checklist('applies: ["**"]'),
  }
  const items = [`${plugin}/proof.md`, `${project}/a.md`]
  const planted: ChecklistRule = { name: 'planted', files: () => Promise.resolve({ items, unreadable: [] }) }
  expect(await namedFor(files, 'src/a.ts', planted)).toEqual([
    `${plugin}/b.md`,
    `${project}/a.md`,
    `${plugin}/proof.md`,
  ])
})
