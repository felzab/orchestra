// `config` with `project`: one yes is kept for the project's commands, and they are saved and committed.
import type { EngineInterface } from 'claude-code'
import { expect, test } from 'claude-code/testing'
import type { JsonObject } from '../mod/core/types.ts'
import { makeScope } from '../mod/events/session.ts'
import { mayRun } from '../mod/io/command-approval.ts'
import { answerCall, type Incoming } from '../mod/ops/do.ts'
import { makeRegistry } from '../mod/ops/registry.ts'
import { configProjectTexts as texts } from '../mod/text/config-project.ts'
import { callOf, cutAt, data, logged, makeCaller, me, run, shownIn, withGit, worked } from './caller.ts'
import { makeGit } from './git.ts'

const settings = '/shop/.claude/orchestra/config.json'
const record = `${data}/shop/work.json`
const both = { 'tree.setup': 'npm ci', gate: 'npm test' }
const step = { 'land.steps': [{ command: 'npm run format', paths: ['src/**'] }] }

/** The session's checkout on its branch, with these files committed, and changes of the person's, one of them staged. */
function shop(files: Readonly<Record<string, string>> = {}, branch: string | null = 'shop-1') {
  const given = worked(me, cutAt('0a1b2c3', { branch }))
  const made = makeCaller({ ...given, files: { ...given.files, ...files } })
  const git = makeGit(made.files)
  const ask = (...args: readonly string[]): string => git.run('/shop', args).stdout
  ask('init', '-b', 'main')
  ask('add', '-A')
  ask('commit', '-m', 'first')
  ask('switch', '-c', 'shop-1')
  made.files.set('/shop/a.txt', 'changed')
  made.files.set('/shop/staged.txt', 'staged')
  ask('add', 'staged.txt')
  const { $ } = withGit(made, git)
  /** What the commit does once it is made or refused, in place of answering. */
  const onCommit = { do: null as (() => never) | null, isMade: true }
  const engine = {
    ...$,
    process: {
      run: async (argv: readonly string[], init: { readonly cwd?: string }) => {
        const isHit = onCommit.do !== null && argv.includes('commit')
        const answer = isHit && !onCommit.isMade ? null : await $.process.run([...argv], init)
        if (isHit) onCommit.do?.()
        return answer
      },
    },
  } as unknown as EngineInterface
  return {
    ...made,
    git,
    ask,
    onCommit,
    call: (input: JsonObject, how: Partial<Incoming> = {}) =>
      answerCall(engine, makeRegistry(engine), { ...callOf('config', 'coordinator', input), ...how }, run),
    /** The paths the branch changed, and its commits. */
    branch: () => [ask('diff', '--name-only', '-z', 'main', 'shop-1'), ask('rev-list', 'main..shop-1').split('\n').length - 1],
    held: () => JSON.parse(made.files.get(settings) ?? 'null') as unknown,
    yes: () =>
      [...made.files].flatMap(([path, text]) =>
        path.startsWith(`${data}/policies/`) ? [JSON.parse(text) as { question: string; words: string }] : [],
      ),
    may: async (command: string) => mayRun(engine, await makeScope(engine, run), command),
  }
}
const oneCommit = ['.claude/orchestra/config.json\0', 1]

test('one yes covers each command that is handed over, which stand in one commit of that file alone', async () => {
  const token = ['ghp', 'Zq7Rw2Lx9Tb4'.repeat(3)].join('_')
  for (const { before, project, after, allowed, shown } of [
    { before: null, project: both, after: both, allowed: ['npm ci', 'npm test'], shown: 2 },
    // One that was struck out leaves the other alone.
    { before: null, project: { gate: 'npm test' }, after: { gate: 'npm test' }, allowed: ['npm test'], shown: 1 },
    // A landing step of the file that had no yes yet.
    {
      before: { $schema: 'x', ...step },
      project: { ...both, ...step },
      after: { $schema: 'x', ...step, ...both },
      allowed: ['npm ci', 'npm test', 'npm run format'],
      shown: 2,
    },
  ]) {
    const desk = shop(before === null ? {} : { [settings]: JSON.stringify(before) })
    // What the file holds without a yes is named beside the settings, and nothing once it has one.
    const last = async () => (await desk.call({})).text.split('\n').at(-1)
    expect((await last()) === texts.withoutYes(['npm run format'])).toBe(before !== null)
    const { text, exitCode } = await desk.call({ project, words: `Yes, go on. ${token}` })
    expect([exitCode, desk.branch(), desk.held()]).toEqual([0, oneCommit, after])
    expect(text).toContain(texts.committed('shop-1'))
    expect(desk.ask('status', '--porcelain', '-z')).toBe(' M a.txt\0A  staged.txt\0')
    expect(shownIn(desk)).toHaveLength(shown)
    expect(desk.yes().map(({ words }) => [words.startsWith('Yes, go on. '), words.includes(token)])).toEqual(
      allowed.map(() => [true, false]),
    )
    for (const command of allowed) expect([command, await desk.may(command)]).toEqual([command, 'allowed'])
    expect(desk.asked).toEqual([])
    // A command that was not handed over is shown by its own dialog.
    await desk.may('npm run other')
    expect(desk.asked).toHaveLength(1)

    // Made again, it finds nothing to do.
    const again = await desk.call({ project })
    expect([again, desk.branch(), desk.yes().length]).toEqual([
      { text: texts.already, exitCode: 0 },
      oneCommit,
      allowed.length,
    ])
    expect([logged(desk), (await last())?.startsWith('tree.setup: ')]).toEqual([['configured'], true])
  }
})

test('a session that plans keeps the yes alone, and the one that builds commits and asks nothing', async () => {
  const desk = shop({}, null)
  const planned = await desk.call({ project: both, words: 'Approved.' })
  expect([planned.exitCode, desk.branch(), desk.held(), desk.yes().length]).toEqual([0, ['', 0], null, 2])
  expect(planned.text).toContain(texts.noBranch)
  desk.files.set(record, (desk.files.get(record) ?? '').replace(/"branch": ?null/, '"branch":"shop-1"'))
  // Another command by now is none they agreed to.
  const other = await desk.call({ project: { ...both, gate: 'npm test -- --bail' } })
  expect(other).toEqual({ text: texts.noWords(['npm test -- --bail']), exitCode: 1 })
  expect([desk.held(), desk.yes().length]).toEqual([null, 2])
  expect((await desk.call({ project: both })).exitCode).toBe(0)
  expect([desk.branch(), desk.held(), desk.asked]).toEqual([oneCommit, both, []])
})

test('where Git ignores the file it is written and not committed, and the answer says so', async () => {
  const desk = shop({ '/shop/.gitignore': '.claude/\n' })
  const { text, exitCode } = await desk.call({ project: both, words: 'Yes.' })
  expect([exitCode, desk.branch(), desk.held()]).toEqual([0, ['', 0], both])
  expect(text).toContain(texts.ignored)
})

test('a commit that a hook refuses or that takes too long is told, and the same call makes it later', async () => {
  const desk = shop()
  desk.git.hooks.set('pre-commit', 'not clean')
  const late = (): never => {
    throw new Error('$.process.run(git) aborted: still running after 600000 ms')
  }
  const refused = await desk.call({ project: both, words: 'Yes.' })
  desk.git.hooks.clear()
  desk.onCommit.do = late
  desk.onCommit.isMade = false
  const slow = await desk.call({ project: both })
  for (const [{ text, exitCode }, words] of [
    [refused, '> not clean'],
    [slow, '> Git needed longer than ten minutes'],
  ] as const) {
    expect([exitCode, text.includes(words)]).toEqual([1, true])
  }
  expect([desk.branch(), desk.held()]).toEqual([['', 0], both])
  // It was cut off behind its commit.
  desk.onCommit.isMade = true
  expect(await desk.call({ project: both })).toEqual({ text: texts.committed('shop-1'), exitCode: 0 })
  expect(desk.branch()).toEqual(oneCommit)
})

test('no script gives a yes, and on another branch the yes is kept and the project left as it is', async () => {
  const input = { project: both, words: 'Yes.' }
  const desk = shop()
  const script = await desk.call(input, { caller: 'person', origin: null })
  expect([script, desk.yes(), desk.held()]).toEqual([{ text: texts.notByScript, exitCode: 1 }, [], null])
  desk.git.run('/shop', ['switch', '-c', 'mine'])
  const elsewhere = await desk.call(input)
  expect([elsewhere.exitCode, desk.yes().length, desk.held()]).toEqual([1, 2, null])
  expect(elsewhere.text).toContain('Switch back to "shop-1"')
})
