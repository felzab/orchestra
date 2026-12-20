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
  ['a.(b)+$^|.ts', ['a.(b)+$^|.ts'], ['ab', 'a.bb', 'a.(b)$^|.ts']],
  // A path is read with its `.` and `..` taken out.
  ['docs/**', ['src/../docs/a.md', 'docs/./a.md', 'docs//a.md'], ['src/../src/a.ts', 'docs/../a.md']],
  // A glob holding `{` or `[` is no glob of the forms read, and matches nothing, not even a path spelled as it is.
  ['src/*.{ts,tsx}', [], ['src/a.ts', 'src/*.{ts,tsx}']],
  ['src/[ab].ts', [], ['src/a.ts', 'src/[ab].ts']],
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

test('a glob of many stars, or of many ** segments, answers at once on a long path', () => {
  const started = Date.now()
  // A matcher that tries every split takes seconds on the first, and on the last two longer than any call may wait.
  expect(isMatched(['********.md'], [`${'a'.repeat(30)}.ts`])).toBe(false)
  expect(Date.now() - started).toBeLessThan(500)
  expect(isMatched(['**********.md'], [`${'a'.repeat(60)}.ts`])).toBe(false)
  expect(isMatched(['**/**/**/**/**/**/**/**/x'], [Array(40).fill('a').join('/')])).toBe(false)
  expect(isMatched(['**/**/**/**/x'], ['a/b/x'])).toBe(true)
  expect(Date.now() - started).toBeLessThan(500)
})
