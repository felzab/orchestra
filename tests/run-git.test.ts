// How orchestra runs git: in its own words, in the folder given, and what a git that cannot be started comes to.
import type { EngineInterface } from 'claude-code'
import { expect, test } from 'claude-code/testing'
import { git } from '../mod/io/git.ts'
import { gitTexts } from '../mod/text/git.ts'
import { makeCaller } from './caller.ts'
import { standIn } from './engine.ts'

const running = (run: (...given: unknown[]) => Promise<unknown>): EngineInterface =>
  standIn(makeCaller().$, { process: { run } })

test('git runs in the folder given with its own words, and its exit code is an answer', async () => {
  const calls: unknown[] = []
  const answer = { exitCode: 1, stdout: 'out', stderr: 'err' }
  const $ = running((...given) => {
    calls.push(given)
    return Promise.resolve({ ...answer, signal: null })
  })
  expect(await git($, '/shop', ['status'], { timeoutMs: 5, env: { GIT_DIR: '/shop/.git' } })).toEqual({ kind: 'refused', code: 1, printed: 'out', words: 'out\nerr' })
  expect(calls).toEqual([
    [
      ['git', 'status'],
      { cwd: '/shop', timeoutMs: 5, env: { LC_ALL: 'C', GIT_OPTIONAL_LOCKS: '0', GIT_DIR: '/shop/.git' } },
    ],
  ])
})

test('one that cannot be started is missing, and one that ran out of its time says so', async () => {
  expect(await git(makeCaller().$, '/shop', ['status'])).toEqual({ kind: 'missing', words: gitTexts.missing })
  // A Mac's own stand-in for git starts. What a commit hook says of `xcrun` is an answer.
  for (const [stderr, isMissing] of [
    ['xcode-select: note: No developer tools were found, requesting install.\n', true],
    ['xcrun: error: invalid active developer path (/Library/Developer/CommandLineTools)\n', true],
    ['xcrun: error: unable to find utility "swiftformat", not a developer tool or in PATH\n', false],
  ] as const) {
    const answer = { exitCode: 1, stdout: '', stderr }
    expect(
      await git(
        running(() => Promise.resolve(answer)),
        '/shop',
        ['status'],
      ),
    ).toMatchObject(isMissing ? { kind: 'missing' } : { kind: 'refused', words: stderr.trim() })
  }
  const late = running(() => Promise.reject(new Error('did not finish within 5ms')))
  await expect(git(late, '/shop', ['status'])).rejects.toThrow('did not finish within 5ms')
})
