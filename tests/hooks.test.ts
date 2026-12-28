// A commit and a merge with the project's own hooks.
import { expect, test } from 'claude-code/testing'
import type { EngineInterface, ProcessRunInit } from 'claude-code'
import { gitWithHooks } from '../mod/io/hooks.ts'
import { makeCaller } from './caller.ts'
import { makeGit } from './git.ts'

interface Answer {
  readonly exitCode: number
  readonly stdout: string
  readonly stderr: string
}

/** What Claude Code's own two values look like, by which it switches the hooks off. */
const switchedOff = 'command\t/dev/null\ncommand\t/dev/null\n'
const refused: Answer = { exitCode: 1, stdout: '', stderr: 'the till has no test\n' }
/** The same as a caller gets it. */
const said = { kind: 'refused', code: 1, printed: '', words: 'the till has no test' }

/**
 * The folder `/shop` with a git that knows these values of `core.hooksPath`, each with its scope, and answers a commit by
 * `refused`. An answer in `given` stands in for git's to that command. `commits` holds each commit it was asked for, and
 * `languages` the two variables each ran with.
 */
function shopWithHooks(values: string, given: Readonly<Record<string, Answer | 'missing'>> = {}, files = {}, env = {}) {
  const engine = makeCaller({ files: { '/shop/sub/till.ts': '', ...files }, env: { HOME: '/home/ada', ...env } })
  const made = makeGit(engine.files)
  made.run('/shop', ['init', '-b', 'main'])
  const commits: unknown[] = []
  const languages: unknown[] = []
  const answers: Readonly<Record<string, Answer | 'missing'>> = {
    config: { exitCode: values === '' ? 1 : 0, stdout: values, stderr: '' },
    ...given,
  }
  const run = ([, ...args]: readonly string[], { cwd = '', timeoutMs, stdin, env }: ProcessRunInit) => {
    const answer = answers[args[0] ?? '']
    if (answer === 'missing') return Promise.reject(new Error('$.process.run(git) failed to start: ENOENT'))
    if (answer !== undefined) return Promise.resolve(answer)
    if (args[0] === 'rev-parse') return Promise.resolve(made.run(cwd, args))
    commits.push([args, cwd, timeoutMs, stdin])
    languages.push([env?.LC_ALL, env?.LANGUAGE])
    return Promise.resolve(refused)
  }
  return { $: { ...engine.$, process: { run } } as unknown as EngineInterface, commits, languages }
}

test('a commit runs with the hooks in the folder git keeps, given as a whole path, and has ten minutes', async () => {
  for (const [folder, values] of [
    ['/shop', switchedOff],
    ['/shop/sub', switchedOff],
    ['/shop', ''],
  ] as const) {
    const { $, commits } = shopWithHooks(values)
    // What a hook says reaches the caller as it is.
    expect(await gitWithHooks($, folder, ['commit', '-F', '-'], { stdin: 'Till' })).toEqual(said)
    expect(commits).toEqual([[['-c', 'core.hooksPath=/shop/.git/hooks', 'commit', '-F', '-'], folder, 600_000, 'Till']])
  }
})

test('the folder the project names for its hooks is handed on as it is written, the last one of several', async () => {
  for (const [values, hooks] of [
    ['local\t.husky/_\n', '.husky/_'],
    ['global\t~/hooks\n', '~/hooks'],
    ['global\t~/hooks\nlocal\t.husky/_\n', '.husky/_'],
    ['local\tC:/Café & Bar/my hooks\n', 'C:/Café & Bar/my hooks'],
  ] as const) {
    const { $, commits } = shopWithHooks(`${values}${switchedOff}`)
    await gitWithHooks($, '/shop', ['merge', 'till'], { timeoutMs: 5 })
    expect(commits).toEqual([[['-c', `core.hooksPath=${hooks}`, 'merge', 'till'], '/shop', 5, undefined]])
  }
})

test("an agent's copy that lacks the project's folder of hooks takes the one of the session's checkout", async () => {
  const files = { '/shop/.husky/_/commit-msg': '', '/shop/.hooks/commit-msg': '', '/tree/.hooks/commit-msg': '' }
  for (const [named, hooks] of [
    ['.husky/_', '/shop/.husky/_'],
    ['.hooks', '.hooks'],
    ['nowhere', 'nowhere'],
  ] as const) {
    const { $, commits } = shopWithHooks(`local\t${named}\n${switchedOff}`, {}, files)
    await gitWithHooks($, '/tree', ['commit'])
    expect(commits).toEqual([[['-c', `core.hooksPath=${hooks}`, 'commit'], '/tree', 600_000, undefined]])
  }
})

test("a hook gets the person's own locale and not the one git is read in, and git's words stay English", async () => {
  for (const [env, locale] of [
    [{}, ''],
    [{ LC_ALL: 'de_DE.UTF-8', LANGUAGE: 'de' }, 'de_DE.UTF-8'],
  ] as const) {
    const { $, languages } = shopWithHooks(switchedOff, {}, {}, env)
    await gitWithHooks($, '/shop', ['commit'])
    expect(languages).toEqual([[locale, 'en']])
  }
})

test('nothing is committed where git cannot say which hooks there are', async () => {
  const broken: Answer = { exitCode: 128, stdout: '', stderr: 'fatal: bad config line 1\n' }
  for (const [command, answer] of [
    ['config', broken],
    ['rev-parse', broken],
    ['config', 'missing'],
  ] as const) {
    const { $, commits } = shopWithHooks(switchedOff, { [command]: answer })
    expect(await gitWithHooks($, '/shop', ['commit', '-m', 'Till'])).toMatchObject(
      answer === 'missing' ? { kind: 'missing' } : { kind: 'refused', words: 'fatal: bad config line 1' },
    )
    expect(commits).toEqual([])
  }
})
