import { expect, test } from 'claude-code/testing'
import type { PagesFor } from '../mod/core/pages.ts'
import type { PromptParts } from '../mod/core/prompt.ts'
import { promptFiles, promptOf } from '../mod/core/prompt.ts'

const root = 'C:/plugins/orchestra'
const workspace = 'C:/projects/shop'
const orderPath = 'C:/data/shop/briefs/S1-BUILD.md'

/** Each page stands for itself by its name, as `# traps` for `guide/traps.md`, so that a comparison shows the order. */
const pagesOf = (given: PagesFor): string[] =>
  promptFiles(root, workspace, given).pages.map((path) => `# ${path.slice(`${root}/guide/`.length, -'.md'.length)}\n`)

const parts = (given: PagesFor, more: Partial<PromptParts> = {}): PromptParts => ({
  pages: pagesOf(given),
  goalAdditions: '# goal additions\n',
  jobPage: `# job ${given.job}\n`,
  order: '# order',
  orderPath,
  ...more,
})

const lastLine = 'Your order is the file `C:/data/shop/briefs/S1-BUILD.md`.'

test("the goal additions are read from the project, and the job's page and the guide pages from the plugin", () => {
  expect(promptFiles(root, workspace, { job: 'measure', paths: [], isPlanSession: false })).toEqual({
    pages: ['C:/plugins/orchestra/guide/method.md', 'C:/plugins/orchestra/guide/traps.md'],
    goalAdditions: 'C:/projects/shop/.claude/orchestra/goals.md',
    jobPage: 'C:/plugins/orchestra/jobs/measure.md',
  })
})

test('a build on code begins with the method, traps and coding pages and holds no goals page', () => {
  const prompt = promptOf(parts({ job: 'build', paths: ['src/shop.ts'], isPlanSession: false }))
  expect(prompt).toBe(`# method\n\n# traps\n\n# code\n\n# goal additions\n\n# job build\n\n# order\n\n${lastLine}`)
})

test('a runner on an exercise gets the method and traps pages and no other guide page', () => {
  const prompt = promptOf(parts({ job: 'exercise', paths: ['src/shop.ts'], isPlanSession: false }))
  expect(prompt).toBe(`# method\n\n# traps\n\n# goal additions\n\n# job exercise\n\n# order\n\n${lastLine}`)
})

test('a read-plan begins with the goals and method pages', () => {
  const prompt = promptOf(parts({ job: 'read-plan', paths: [], isPlanSession: true }))
  expect(prompt).toBe(`# goals\n\n# method\n\n# goal additions\n\n# job read-plan\n\n# order\n\n${lastLine}`)
})

test("a reviewer's prompt holds no traps page", () => {
  const prompt = promptOf(parts({ job: 'review-code', paths: ['src/shop.ts'], isPlanSession: false }))
  expect(prompt).toBe(`# method\n\n# code\n\n# goal additions\n\n# job review-code\n\n# order\n\n${lastLine}`)
})

test('goal additions of 20,000 bytes stand whole in the prompt', () => {
  const line = 'Every agent of this project keeps its tests green.\n'
  const goalAdditions = `# Our goals\n${line.repeat(300)}`.padEnd(20_000, '.')
  expect(goalAdditions.length).toBe(20_000)
  const prompt = promptOf(parts({ job: 'build', paths: ['src/shop.ts'], isPlanSession: false }, { goalAdditions }))
  expect(prompt).toBe(`# method\n\n# traps\n\n# code\n\n${goalAdditions}\n\n# job build\n\n# order\n\n${lastLine}`)
})

test('a job without a page in the tree, in a project without goal additions, is briefed without either', () => {
  const given: PagesFor = { job: 'review-intent', paths: [], isPlanSession: false }
  const prompt = promptOf(parts(given, { goalAdditions: null, jobPage: null }))
  expect(prompt).toBe(`# goals\n\n# method\n\n# order\n\n${lastLine}`)
})

test("the last line names the order's absolute path as the definitions name the order", () => {
  const prompt = promptOf(parts({ job: 'fix', paths: ['README.md'], isPlanSession: false }))
  expect(prompt.split('\n').at(-1)).toBe('Your order is the file `C:/data/shop/briefs/S1-BUILD.md`.')
})
