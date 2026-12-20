import { expect, test } from 'claude-code/testing'
import type { Job } from '../mod/core/jobs.ts'
import { jobs } from '../mod/core/jobs.ts'
import type { PagesFor } from '../mod/core/pages.ts'
import { guidePages } from '../mod/core/pages.ts'

const root = 'C:/plugins/orchestra'
const page = (name: string): string => `${root}/guide/${name}.md`

const code = ['src/shop.ts']
const words = ['docs/shop.md']
const both = ['src/shop.ts', 'README.MD']

/** Each case: the job, the item's paths, whether it is a plan session, and the whole list of pages it gets. */
const cases: readonly (readonly [Job, readonly string[], boolean, readonly string[]])[] = [
  ['build', code, false, ['method', 'traps', 'code']],
  ['build', words, false, ['method', 'traps', 'writing']],
  ['build', both, false, ['method', 'traps', 'code', 'writing']],
  ['build', [], false, ['method', 'traps', 'code', 'writing']],
  ['build', code, true, ['goals', 'method', 'traps', 'code']],
  ['build', ['design/a.mdx', 'notes.txt', 'a.rst', 'b.adoc', 'c.docx', 'd.odt'], false, ['method', 'traps', 'writing']],
  ['fix', words, false, ['method', 'traps', 'writing']],
  ['fix', [], true, ['goals', 'method', 'traps', 'code', 'writing']],
  ['research', code, false, ['method', 'traps']],
  ['exercise', code, false, ['method', 'traps']],
  ['proof', words, true, ['method', 'traps']],
  ['measure', [], false, ['method', 'traps']],
  ['review-proof', code, false, ['method', 'traps']],
  ['check-finding', code, false, ['method', 'traps']],
  ['review-code', words, false, ['method', 'code']],
  ['review-words', code, false, ['method', 'writing']],
  ['review-intent', both, true, ['goals', 'method']],
  ['review-intent', code, false, ['goals', 'method']],
  ['read-plan', [], true, ['goals', 'method']],
  ['read-plan', words, false, ['goals', 'method']],
]

for (const [job, paths, isPlanSession, pages] of cases) {
  const where = `${paths.length === 0 ? 'no path' : paths.join(', ')}${isPlanSession ? ' in a plan session' : ''}`
  test(`a ${job} on ${where} gets ${pages.join(', ')}`, () => {
    const given: PagesFor = { job, paths, isPlanSession }
    expect(guidePages(root, given)).toEqual(pages.map(page))
  })
}

test('every job has a case', () => {
  expect(jobs.filter((job) => !cases.some(([one]) => one === job))).toEqual([])
})
