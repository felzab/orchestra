import { expect, test } from 'claude-code/testing'
import type { Job } from '../mod/core/jobs.ts'
import { guidePages } from '../mod/core/pages.ts'
import type { Stage } from '../mod/core/records.ts'

const root = 'C:/plugins/orchestra'

const code = ['src/shop.ts']
const words = ['docs/shop.md']
const both = ['src/shop.ts', 'README.MD']

/** Each case: the job, the item's paths, whether it is a plan session, the whole list of pages it gets, and the stage. */
const cases: readonly (readonly [Job, readonly string[], boolean, readonly string[], Stage?])[] = [
  ['build', code, false, ['method', 'traps', 'code']],
  ['build', both, false, ['method', 'traps', 'code', 'writing']],
  ['build', [], false, ['method', 'traps', 'code', 'writing']],
  ['build', code, true, ['goals', 'method', 'traps', 'code']],
  ['build', ['design/a.mdx', 'notes.txt', 'a.rst', 'b.adoc', 'c.docx', 'd.odt', 'e.pdf', 'f.pptx', 'g.odp', 'h.doc', 'i.ppt'], false, ['method', 'traps', 'writing']],
  ['fix', words, true, ['goals', 'method', 'traps', 'writing']],
  ['review-proof', both, true, ['method', 'traps']],
  ['review-code', words, false, ['method', 'code']],
  // The first reader of a work of one part, or the one reader of an item of both kinds.
  ['review-code', both, false, ['method', 'code', 'writing'], 'slice'],
  ['review-code', both, false, ['method', 'code'], 'whole'],
  ['review-words', code, false, ['method', 'writing']],
  ['review-intent', both, true, ['goals', 'method']],
  ['read-plan', words, false, ['goals', 'method']],
]

test("an agent gets the pages of its job, by its item's paths and by whether the session is the plan session", () => {
  for (const [job, paths, isPlanSession, pages, stage] of cases) {
    const given = { job, paths, isPlanSession, ...(stage && { stage }) }
    expect([given, guidePages(root, given)]).toEqual([given, pages.map((name) => `${root}/guide/${name}.md`)])
  }
})
