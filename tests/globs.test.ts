import { expect, test } from 'claude-code/testing'
import { isMatched } from '../mod/core/globs.ts'

/** Each glob with the paths it matches and those it does not. */
const cases: readonly (readonly [string, readonly string[], readonly string[]])[] = [
  ['src/**', ['src/a.ts', 'src/x/y/b.ts', './src/a.ts', 'src\\x\\b.ts'], ['srcx/a.ts', 'docs/src/a.ts', 'src']],
  ['**', ['a', 'src/a.ts', 'docs/x/a.md'], []],
  ['**/*.md', ['a.md', 'docs/a.md', 'docs/x/a.md'], ['a.mdx', 'docs/a.ts']],
  ['*.ts', ['a.ts', 'b.test.ts'], ['src/a.ts', 'a.tsx']],
  ['src/**/test/*.ts', ['src/test/a.ts', 'src/x/y/test/a.ts'], ['src/test/x/a.ts', 'test/a.ts']],
  ['docs/?.md', ['docs/a.md'], ['docs/ab.md', 'docs/.md', 'docs/a/b.md']],
  ['a.(b)+[c]$', ['a.(b)+[c]$'], ['ab', 'a.bb']],
]

for (const [glob, matched, unmatched] of cases) {
  test(`the glob ${glob} matches each path it names, and no other`, () => {
    expect(matched.filter((path) => !isMatched([glob], [path]))).toEqual([])
    expect(unmatched.filter((path) => isMatched([glob], [path]))).toEqual([])
  })
}

test('a path that a glob behind ! matches as well counts as not matched, and another path of the list still can', () => {
  const globs = ['**', '!**/*.md']
  expect(isMatched(globs, ['src/a.ts'])).toBe(true)
  expect(isMatched(globs, ['docs/a.md'])).toBe(false)
  expect(isMatched(globs, ['docs/a.md', 'src/a.ts'])).toBe(true)
  expect(isMatched(['!**/*.md'], ['src/a.ts'])).toBe(false)
  expect(isMatched(['src/**'], [])).toBe(false)
})
