// The first commit of the person's own files, and what it leaves out.
import type { EngineInterface } from 'claude-code'
import { expect, test } from 'claude-code/testing'
import { makeScope } from '../mod/events/session.ts'
import { commitOwn } from '../mod/io/commit-own.ts'
import { commitOwnTexts } from '../mod/text/commit-own.ts'
import { makeCaller, me, run, withGit, worked } from './caller.ts'
import { makeGit } from './git.ts'

test('a list of files longer than Claude Code hands on stops the commit', async () => {
  const engine = makeCaller(worked(me))
  const git = makeGit(engine.files)
  git.run('/shop', ['init', '-b', 'main'])
  const { $ } = withGit(engine, git)
  const many = { exitCode: 0, stdout: `?? ${'a'.repeat(4 * 1024 * 1024 - 3)}`, stderr: '' }
  const planted = {
    ...$,
    process: {
      run: (argv: readonly string[], init: object) =>
        argv[1] === 'status' ? Promise.resolve(many) : $.process.run(argv, init),
    },
  } as unknown as EngineInterface
  const ended = await commitOwn(planted, await makeScope(planted, run), 'The folder as it was')
  expect(ended).toEqual({ kind: 'failed', text: commitOwnTexts.tooMany })
  expect(git.commitOf('HEAD')).toBeNull()
})
