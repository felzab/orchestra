import { expect, test } from 'claude-code/testing'
import { promptFiles, promptOf } from '../mod/core/prompt.ts'

const documentOf = (index: number, source: string, text: string): string =>
  `<document index="${String(index)}">\n<source>${source}</source>\n<document_content>\n${text}</document_content>\n</document>\n`

test('the prompt gives each part whole, in a document that names it, and then the line that names the order', () => {
  // More than 20,000 bytes, which stand whole.
  const goals = `# Our goals\n${'Every agent keeps its tests green.\n'.repeat(600)}`
  const prompt = promptOf({
    pages: ['method', 'traps'].map((name) => ({ path: `C:/orchestra/guide/${name}.md`, text: `# ${name}\n` })),
    goalAdditions: { path: 'C:/shop/.claude/orchestra/goals.md', text: goals },
    jobPage: { path: 'C:/orchestra/jobs/build.md', text: '# build\n' },
    order: { path: 'C:/data/shop/briefs/S1-BUILD.md', text: '# order' },
  })
  const documents = [
    documentOf(1, 'C:/orchestra/guide/method.md', '# method\n'),
    documentOf(2, 'C:/orchestra/guide/traps.md', '# traps\n'),
    documentOf(3, "C:/shop/.claude/orchestra/goals.md, this project's own goals", goals),
    documentOf(4, 'C:/orchestra/jobs/build.md', '# build\n'),
    documentOf(5, 'C:/data/shop/briefs/S1-BUILD.md', '# order\n'),
  ]
  expect(prompt).toBe(
    `<documents>\n${documents.join('')}</documents>\n\nYour order is the file \`C:/data/shop/briefs/S1-BUILD.md\`.`,
  )
})

test('a reader of a large work gets a page of its own in place of the page of its job', () => {
  const pageOf = (isOfLarge?: boolean): string => promptFiles('C:/orchestra', 'C:/shop', { job: 'review-proof', paths: [], isPlanSession: false, isOfLarge }).jobPage
  expect([pageOf(true), pageOf(false), pageOf()]).toEqual(['large', 'proof', 'proof'].map((name) => `C:/orchestra/jobs/review-${name}.md`))
})
