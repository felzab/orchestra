import { expect, test } from 'claude-code/testing'
import type { PagesFor } from '../mod/core/pages.ts'
import type { PromptParts } from '../mod/core/prompt.ts'
import { promptFiles, promptOf } from '../mod/core/prompt.ts'

const root = 'C:/plugins/orchestra'
const workspace = 'C:/projects/shop'

/** Each file stands for itself by its name, as `# traps` for `guide/traps.md`, so that a comparison shows the order. */
const parts = (given: PagesFor, more: Partial<PromptParts> = {}): PromptParts => {
  const files = promptFiles(root, workspace, given)
  return {
    pages: files.pages.map((path) => ({ path, text: `# ${path.slice(`${root}/guide/`.length, -'.md'.length)}\n` })),
    goalAdditions: { path: files.goalAdditions, text: '# goal additions\n' },
    jobPage: { path: files.jobPage, text: `# job ${given.job}\n` },
    order: { path: 'C:/data/shop/briefs/S1-BUILD.md', text: '# order' },
    ...more,
  }
}

const lastLine = 'Your order is the file `C:/data/shop/briefs/S1-BUILD.md`.'
const guide = (page: string): string => `C:/plugins/orchestra/guide/${page}.md`
const goals = "C:/projects/shop/.claude/orchestra/goals.md, this project's own goals"
const order = ['C:/data/shop/briefs/S1-BUILD.md', '# order\n'] as const

const documentPattern =
  /<document index="(\d+)">\n<source>(.*)<\/source>\n<document_content>\n([\s\S]*?)<\/document_content>\n<\/document>\n/g

/** That the prompt holds these documents, numbered from 1, and nothing else but the frame and its last line. */
function expectDocuments(prompt: string, documents: readonly (readonly [source: string, content: string])[]): void {
  const found = [...prompt.matchAll(documentPattern)].map(([, index, source, content]) => [
    Number(index),
    source,
    content,
  ])
  expect(found).toEqual(documents.map(([source, content], index) => [index + 1, source, content]))
  expect(prompt.replace(documentPattern, '')).toBe(`<documents>\n</documents>\n\n${lastLine}`)
}

test("the goal additions are read from the project, and the job's page and the guide pages from the plugin", () => {
  expect(promptFiles(root, workspace, { job: 'measure', paths: [], isPlanSession: false })).toEqual({
    pages: ['C:/plugins/orchestra/guide/method.md', 'C:/plugins/orchestra/guide/traps.md'],
    goalAdditions: 'C:/projects/shop/.claude/orchestra/goals.md',
    jobPage: 'C:/plugins/orchestra/jobs/measure.md',
  })
})

test('a build on code begins with the method, traps and coding pages, each in a document that names it', () => {
  const prompt = promptOf(parts({ job: 'build', paths: ['src/shop.ts'], isPlanSession: false }))
  expect(prompt).toBe(
    [
      '<documents>',
      '<document index="1">',
      '<source>C:/plugins/orchestra/guide/method.md</source>',
      '<document_content>',
      '# method',
      '</document_content>',
      '</document>',
      '<document index="2">',
      '<source>C:/plugins/orchestra/guide/traps.md</source>',
      '<document_content>',
      '# traps',
      '</document_content>',
      '</document>',
      '<document index="3">',
      '<source>C:/plugins/orchestra/guide/code.md</source>',
      '<document_content>',
      '# code',
      '</document_content>',
      '</document>',
      '<document index="4">',
      "<source>C:/projects/shop/.claude/orchestra/goals.md, this project's own goals</source>",
      '<document_content>',
      '# goal additions',
      '</document_content>',
      '</document>',
      '<document index="5">',
      '<source>C:/plugins/orchestra/jobs/build.md</source>',
      '<document_content>',
      '# job build',
      '</document_content>',
      '</document>',
      '<document index="6">',
      '<source>C:/data/shop/briefs/S1-BUILD.md</source>',
      '<document_content>',
      '# order',
      '</document_content>',
      '</document>',
      '</documents>',
      '',
      lastLine,
    ].join('\n'),
  )
})

test('a runner on an exercise gets the method and traps pages and no other guide page', () => {
  const prompt = promptOf(parts({ job: 'exercise', paths: ['src/shop.ts'], isPlanSession: false }))
  expectDocuments(prompt, [
    [guide('method'), '# method\n'],
    [guide('traps'), '# traps\n'],
    [goals, '# goal additions\n'],
    ['C:/plugins/orchestra/jobs/exercise.md', '# job exercise\n'],
    order,
  ])
})

test('a read-plan begins with the goals and method pages', () => {
  const prompt = promptOf(parts({ job: 'read-plan', paths: [], isPlanSession: true }))
  expectDocuments(prompt, [
    [guide('goals'), '# goals\n'],
    [guide('method'), '# method\n'],
    [goals, '# goal additions\n'],
    ['C:/plugins/orchestra/jobs/read-plan.md', '# job read-plan\n'],
    order,
  ])
})

test("a reviewer's prompt holds no traps page", () => {
  const prompt = promptOf(parts({ job: 'review-code', paths: ['src/shop.ts'], isPlanSession: false }))
  expectDocuments(prompt, [
    [guide('method'), '# method\n'],
    [guide('code'), '# code\n'],
    [goals, '# goal additions\n'],
    ['C:/plugins/orchestra/jobs/review-code.md', '# job review-code\n'],
    order,
  ])
})

test('goal additions of 20,000 bytes stand whole in their document', () => {
  const line = 'Every agent of this project keeps its tests green.\n'
  const text = `# Our goals\n${line.repeat(300)}`.padEnd(19_999, '.') + '\n'
  expect(text.length).toBe(20_000)
  const goalAdditions = { path: `${workspace}/.claude/orchestra/goals.md`, text }
  const prompt = promptOf(parts({ job: 'build', paths: ['src/shop.ts'], isPlanSession: false }, { goalAdditions }))
  expectDocuments(prompt, [
    [guide('method'), '# method\n'],
    [guide('traps'), '# traps\n'],
    [guide('code'), '# code\n'],
    [goals, text],
    ['C:/plugins/orchestra/jobs/build.md', '# job build\n'],
    order,
  ])
})

test('a job without a page in the tree, in a project without goal additions, is briefed without either', () => {
  const given: PagesFor = { job: 'review-intent', paths: [], isPlanSession: false }
  const prompt = promptOf(parts(given, { goalAdditions: null, jobPage: null }))
  expectDocuments(prompt, [[guide('goals'), '# goals\n'], [guide('method'), '# method\n'], order])
})
