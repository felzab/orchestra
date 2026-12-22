// A commit and a merge with the project's own hooks.
import { expect, test } from 'claude-code/testing'
import type { EngineInterface, ProcessRunInit } from 'claude-code'
import { gitWithHooks } from '../mod/io/hooks.ts'
import { makeCaller } from './caller.ts'

test('git runs in the folder given with the arguments given, and has ten minutes where nobody gives it a time', async () => {
  const calls: unknown[] = []
  const run = (argv: readonly string[], { cwd, timeoutMs, stdin }: ProcessRunInit) => {
    calls.push([argv, cwd, timeoutMs, stdin])
    return Promise.resolve({ exitCode: 0, stdout: '', stderr: '' })
  }
  const $ = { ...makeCaller().$, process: { run } } as unknown as EngineInterface
  expect(await gitWithHooks($, '/shop', ['commit', '-m', 'Till'])).toEqual({ exitCode: 0, stdout: '', stderr: '' })
  await gitWithHooks($, '/shop', ['commit', '-F', '-'], { timeoutMs: 5, stdin: 'Till' })
  expect(calls).toEqual([
    [['git', 'commit', '-m', 'Till'], '/shop', 600_000, undefined],
    [['git', 'commit', '-F', '-'], '/shop', 5, 'Till'],
  ])
})
