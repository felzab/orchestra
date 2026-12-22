// A commit and a merge with the project's own hooks.
import { expect, test } from 'claude-code/testing'
import type { EngineInterface } from 'claude-code'
import { gitWithHooks } from '../mod/io/hooks.ts'
import { makeCaller } from './caller.ts'

test('git runs in the folder given with the arguments given', async () => {
  const calls: unknown[] = []
  const run = (argv: readonly string[], { cwd }: { readonly cwd?: string }) => {
    calls.push([argv, cwd])
    return Promise.resolve({ exitCode: 0, stdout: '', stderr: '' })
  }
  const $ = { ...makeCaller().$, process: { run } } as unknown as EngineInterface
  expect(await gitWithHooks($, '/shop', ['commit', '-m', 'Till'])).toEqual({ exitCode: 0, stdout: '', stderr: '' })
  expect(calls).toEqual([[['git', 'commit', '-m', 'Till'], '/shop']])
})
