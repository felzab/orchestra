import type { EngineInterface } from 'claude-code'
import { expect, test } from 'claude-code/testing'
import type { PlannedItem, Work } from '../mod/core/records.ts'
import type { ChecklistRule } from '../mod/core/types.ts'
import { appliesRule, checklistsOf } from '../mod/io/checklists.ts'
import { makeRegistry } from '../mod/ops/registry.ts'
import { makeCaller, recorded } from './caller.ts'

const root = '/plugin'
const plugin = `${root}/checklists`
const project = '/shop/.claude/orchestra/checklists'

/** A checklist whose header holds these lines. */
const checklist = (...header: readonly string[]): string =>
  ['---', ...header, 'perspective: [code]', '---', '', '# A checklist', ''].join('\n')

/** An engine whose plugin and project hold these files. */
function engineOf(files: Readonly<Record<string, string>>): EngineInterface {
  const { $ } = makeCaller({ files })
  return { ...$, plugin: { root } } as unknown as EngineInterface
}

const work: Work = recorded
const itemOn = (...paths: readonly string[]): PlannedItem => ({
  id: 'S1',
  title: 'The till',
  paths,
  requirements: [],
  premises: [],
})

/** The checklists of an order on these paths, by the registry's rules or by those given. */
function namedFor(
  $: EngineInterface,
  paths: readonly string[],
  job = 'build',
  rules: readonly ChecklistRule[] = makeRegistry($).checklistRules,
): Promise<readonly string[]> {
  return checklistsOf(rules, { item: itemOn(...paths), job, work }).then(({ items }) => items)
}

test("a project's checklist that applies to src/** is named for a path under src/ and for no other", async () => {
  const $ = engineOf({ [`${project}/till.md`]: checklist('applies: ["src/**"]') })
  expect(await namedFor($, ['src/a.ts'])).toEqual([`${project}/till.md`])
  expect(await namedFor($, ['docs/a.md'])).toEqual([])
  expect(await namedFor($, [])).toEqual([])
})

test('a checklist whose applies reads ** and !**/*.md is named for a code path alone', async () => {
  const $ = engineOf({ [`${plugin}/logic.md`]: checklist('applies: ["**", "!**/*.md"]') })
  expect(await namedFor($, ['src/a.ts'])).toEqual([`${plugin}/logic.md`])
  expect(await namedFor($, ['docs/a.md'])).toEqual([])
})

test('the globs given as a YAML block list count as the JSON list does, a quoted one behind ! among them', async () => {
  const block = checklist('applies:', '  - src/**', "  - '!src/**/*.md'", '  - "!**/*.txt"', 'later:', '  - docs/**')
  const $ = engineOf({ [`${plugin}/logic.md`]: block, [`${plugin}/crlf.md`]: block.replaceAll('\n', '\r\n') })
  expect(await namedFor($, ['src/a.ts'])).toEqual([`${plugin}/crlf.md`, `${plugin}/logic.md`])
  expect(await namedFor($, ['src/a.md'])).toEqual([])
  expect(await namedFor($, ['src/a.txt'])).toEqual([])
  expect(await namedFor($, ['docs/a.ts'])).toEqual([])
})

test('one glob alone, a comment, and a byte-order mark before the header read as YAML reads them', async () => {
  const $ = engineOf({
    [`${plugin}/a.md`]: checklist('applies: src/**'),
    [`${plugin}/b.md`]: checklist('applies: "src/**" # code alone'),
    [`${plugin}/c.md`]: checklist('applies: ["src/**", "!**/*.md"] # code alone'),
    [`${plugin}/d.md`]: checklist('applies:', '  - src/** # code', "  - '!**/*.md'  # but no page"),
    [`${plugin}/e.md`]: `\uFEFF${checklist('applies: ["src/**"]')}`,
  })
  const all = ['a', 'b', 'c', 'd', 'e'].map((name) => `${plugin}/${name}.md`)
  expect(await namedFor($, ['src/a.ts'])).toEqual(all)
  expect(await namedFor($, ['src/a.md'])).toEqual(all.filter((path) => !/[cd]\.md$/.test(path)))
})

test('a flow list of YAML gives its globs, plain or in single quotes, as the JSON list does', async () => {
  const $ = engineOf({
    [`${plugin}/a.md`]: checklist('applies: [src/**, docs/**]'),
    [`${plugin}/b.md`]: checklist("applies: ['src/**']"),
    [`${plugin}/c.md`]: checklist(`applies: [ "src/**" , 'it''s/**', !**/*.md ]`),
  })
  expect(await namedFor($, ['src/a.ts'])).toEqual([`${plugin}/a.md`, `${plugin}/b.md`, `${plugin}/c.md`])
  expect(await namedFor($, ['docs/a.md'])).toEqual([`${plugin}/a.md`])
  expect(await namedFor($, ["it's/a.ts"])).toEqual([`${plugin}/c.md`])
  expect(await namedFor($, ['src/a.md'])).toEqual([`${plugin}/a.md`, `${plugin}/b.md`])
})

test('a checklist whose applies reads a word, or that has no header, is named for no path', async () => {
  const $ = engineOf({
    [`${plugin}/words.md`]: checklist('applies: always'),
    [`${plugin}/quoted.md`]: checklist('applies: "always" # a word'),
    [`${plugin}/bare.md`]: '# No header\n\napplies: ["**"]\n',
    [`${plugin}/notes.txt`]: checklist('applies: ["**"]'),
  })
  expect(await namedFor($, ['src/a.ts', 'docs/a.md', 'always'])).toEqual([])
})

test("both folders are read, the plugin's first, and a folder that does not exist gives none", async () => {
  const $ = engineOf({
    [`${project}/a.md`]: checklist('applies: ["**"]'),
    [`${plugin}/b.md`]: checklist('applies: ["**"]'),
  })
  expect(await namedFor($, ['src/a.ts'])).toEqual([`${plugin}/b.md`, `${project}/a.md`])
  expect(await namedFor(engineOf({}), ['src/a.ts'])).toEqual([])
})

test("a planted rule that gives one job a file puts it into that job's list for an item with no path, and no other's", async () => {
  const $ = engineOf({})
  const planted: ChecklistRule = {
    name: 'planted',
    files: ({ job }) => Promise.resolve({ items: job === 'proof' ? [`${plugin}/proof.md`] : [], unreadable: [] }),
  }
  const rules = [...makeRegistry($).checklistRules, planted]
  expect(await namedFor($, [], 'proof', rules)).toEqual([`${plugin}/proof.md`])
  expect(await namedFor($, [], 'build', rules)).toEqual([])
})

test("an order names the checklists of every rule, the first rule's first, and one that two rules name once", async () => {
  const $ = engineOf({ [`${project}/till.md`]: checklist('applies: ["src/**"]') })
  const items = [`${plugin}/proof.md`, `${project}/till.md`]
  const planted: ChecklistRule = { name: 'planted', files: () => Promise.resolve({ items, unreadable: [] }) }
  const rules = [...makeRegistry($).checklistRules, planted]
  expect(await namedFor($, ['src/a.ts'], 'build', rules)).toEqual([`${project}/till.md`, `${plugin}/proof.md`])
})

test('a rule planted in place of the first leaves out the file the first would name', async () => {
  const $ = engineOf({ [`${project}/till.md`]: checklist('applies: ["src/**"]') })
  const planted: ChecklistRule = { name: 'planted', files: () => Promise.resolve({ items: [], unreadable: [] }) }
  expect(await namedFor($, ['src/a.ts'], 'build', [planted])).toEqual([])
  expect(await namedFor($, ['src/a.ts'], 'build', [appliesRule($)])).toEqual([`${project}/till.md`])
})
