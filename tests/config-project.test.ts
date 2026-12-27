// `config` with `project`: one yes is kept for the project's commands, and they are saved and committed.
import type { EngineInterface } from 'claude-code'
import { expect, test } from 'claude-code/testing'
import type { JsonObject } from '../mod/core/types.ts'
import { makeScope } from '../mod/events/session.ts'
import { mayRun } from '../mod/io/command-approval.ts'
import { answerCall, type Incoming } from '../mod/ops/do.ts'
import { makeRegistry } from '../mod/ops/registry.ts'
import { approvalTexts } from '../mod/text/command-approval.ts'
import { configProjectTexts as texts } from '../mod/text/config-project.ts'
import { gateTexts } from '../mod/text/gate.ts'
import { secretStrings } from '../mod/text/secrets.ts'
import { callOf, cutAt, data, logged, makeCaller, me, run, shownIn, withGit, worked } from './caller.ts'
import { makeGit } from './git.ts'

const settings = '/shop/.claude/orchestra/config.json'
const record = `${data}/shop/work.json`
const both = { 'tree.setup': 'npm ci', gate: 'npm test' }

const token = ['ghp', 'Zq7Rw2Lx9Tb4'.repeat(3)].join('_')
/** Claude Code's own look takes whatever is given to such a name, a variable among it. */
const redact = (text: string) => Promise.resolve(text.replace(/(?<=TOKEN=["']?)[^\s"']{4,}/g, '[REDACTED]'))

/** The session's checkout on its branch, with these files committed, and changes of the person's, one of them staged. */
function shop(files: Readonly<Record<string, string>> = {}, branch: string | null = 'shop-1', answers: readonly string[] = []) {
  const given = worked(me, cutAt('0a1b2c3', { branch, carried: ['a.txt', 'staged.txt'] }))
  const made = makeCaller({ ...given, answers, files: { ...given.files, ...files } })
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
  /** What breaks: a commit that is still running after ten minutes, the file of a yes with this text in it, and a list of all that changed, which is longer than Claude Code hands on. */
  const breaks = { isLate: false, yesTo: null as string | null, isLong: true }
  const engine = {
    ...$,
    session: { ...$.session, redact },
    fs: {
      ...$.fs,
      write: (path: string, text: string) =>
        breaks.yesTo !== null && path.includes('/policies/') && text.includes(breaks.yesTo)
          ? Promise.reject(new Error(`$.fs.write(${path}) failed: ENOSPC`))
          : $.fs.write(path, text),
    },
    process: {
      run: async (argv: readonly string[], init: { readonly cwd?: string }) => {
        if (breaks.isLate && argv.includes('commit')) {
          throw new Error('$.process.run(git) aborted: still running after 600000 ms')
        }
        const answer = await $.process.run([...argv], init)
        return breaks.isLong && argv.includes('status') && !argv.includes('--') ? { ...answer, isStdoutTruncated: true } : answer
      },
    },
  } as unknown as EngineInterface
  return {
    ...made,
    git,
    ask,
    breaks,
    call: (input: JsonObject, how: Partial<Incoming> = {}) =>
      answerCall(engine, makeRegistry(engine), { ...callOf('config', 'coordinator', input), ...how }, run),
    gate: () => answerCall(engine, makeRegistry(engine), callOf('gate', 'coordinator', {}), run),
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
  const [format, codegen, build] = ['format', 'codegen', 'build'].map((name) => `npm run ${name}`) as [string, string, string]
  for (const { before, project, after, allowed, changed, unnamed } of [
    { before: null, project: both, after: both, allowed: ['npm ci', 'npm test'], changed: 2, unnamed: [[], []] },
    // One that was struck out leaves the other alone.
    { before: null, project: { gate: 'npm test' }, after: { gate: 'npm test' }, allowed: ['npm test'], changed: 1, unnamed: [[], []] },
    // Landing steps of the file that had no yes yet. The one that was struck out stays there without one.
    {
      before: {
        $schema: 'x',
        'land.steps': [format, codegen, build].map((command) => ({ command, paths: ['src/**'] })),
      },
      project: {
        'land.steps': [
          { paths: ['src/**'], command: format },
          { command: build, paths: ['lib/**'] },
        ],
        ...both,
      },
      after: {
        $schema: 'x',
        'land.steps': [
          { command: format, paths: ['src/**'] },
          { command: codegen, paths: ['src/**'] },
          { command: build, paths: ['lib/**'] },
        ],
        ...both,
      },
      allowed: [format, build, 'npm ci', 'npm test'],
      changed: 3,
      unnamed: [[format, codegen, build], [codegen]],
    },
  ]) {
    const desk = shop(before === null ? {} : { [settings]: JSON.stringify(before) })
    // What the file holds without a yes is named beside the settings, and nothing once it has one.
    const last = async () => (await desk.call({})).text.split('\n').at(-1)
    const named = (commands: readonly string[] = []) =>
      commands.length === 0 ? expect.stringMatching(/^tree\.setup: /) : texts.withoutYes(commands)
    expect(await last()).toEqual(named(unnamed[0]))
    const { text, exitCode } = await desk.call({ project, words: `Yes, go on. ${token}` })
    expect([exitCode, desk.branch(), desk.held()]).toEqual([0, oneCommit, after])
    expect(text).toContain(texts.committed('shop-1'))
    expect(text).toContain(secretStrings.notKept)
    expect(text).not.toContain(texts.alsoHeld)
    expect(desk.ask('status', '--porcelain', '-z')).toBe(' M a.txt\0A  staged.txt\0')
    // The person sees each yes, and then each entry that changed.
    expect(shownIn(desk).slice(0, allowed.length)).toEqual(allowed.map(texts.noted))
    expect(shownIn(desk)).toHaveLength(allowed.length + changed)
    expect(desk.yes().map(({ words }) => [words.startsWith('Yes, go on. '), words.includes(token)])).toEqual(
      allowed.map(() => [true, false]),
    )
    for (const command of allowed) expect([command, await desk.may(command)]).toEqual([command, 'allowed'])
    expect(desk.asked).toEqual([])
    expect(await last()).toEqual(named(unnamed[1]))

    // Made again, it finds nothing to do.
    const again = await desk.call({ project })
    expect([again, desk.branch(), desk.yes().length]).toEqual([
      { text: texts.already, exitCode: 0 },
      oneCommit,
      allowed.length,
    ])
    expect(logged(desk)).toEqual(['configured'])
    // A command that was not handed over is shown by its own dialog.
    await desk.may(codegen)
    expect(desk.asked).toHaveLength(1)
  }
})

test('the steps of a landing are saved in the order that was agreed, and one that was not named stays behind the one before it', async () => {
  const [install, types, build, docs] = ['npm ci', 'npm run types', 'npm run build', 'npm run docs'].map((command) => ({ command, paths: ['src/**'] }))
  for (const [name, before, agreed, after] of [
    ['a new one in front', [types], [install, types], [install, types]],
    ['another order', [types, install], [install, types], [install, types]],
    ['one not named, between two', [types, docs, build], [install, types, build], [install, types, docs, build]],
    ['one not named, at the front', [docs, types], [install, types], [docs, install, types]],
    ['two not named', [types, docs, build], [install, types], [install, types, docs, build]],
  ] as const) {
    const desk = shop({ [settings]: JSON.stringify({ 'land.steps': before }) })
    const project = { 'land.steps': agreed } as unknown as JsonObject
    expect([name, (await desk.call({ project, words: 'Yes.' })).exitCode, desk.held()]).toEqual([name, 0, { 'land.steps': after }])
    expect([name, await desk.call({ project })]).toEqual([name, { text: texts.already, exitCode: 0 }])
  }
})

test('a command that is saved by its name alone is told at once to lack a yes, and one that has it is not', async () => {
  const desk = shop()
  const { text, exitCode } = await desk.call({ set: { gate: 'npm test' } })
  expect([exitCode, text.split('\n').at(-1)]).toEqual([0, texts.withoutYes(['npm test'])])
  await desk.call({ project: { gate: 'npm test' }, words: 'Yes.' })
  for (const said of [(await desk.call({ set: { gate: 'npm test' } })).text, (await desk.call({ set: { keepWorkingFilesDays: 30 } })).text]) {
    expect(said).not.toContain(texts.withoutYes(['npm test']))
  }
})

test('a command that Claude sets is asked about at once and committed after a yes, and while the person is away nobody is asked', async () => {
  const set = { set: { gate: 'npm test' } }
  const { above, entries, below } = approvalTexts.question(['npm test'])
  const question = `${above}${entries.join('\n')}${below}`
  const [yes, no] = [approvalTexts.yes(1), approvalTexts.no(1)]

  const agreed = shop({}, 'shop-1', [yes])
  const { text, exitCode } = await agreed.call(set)
  expect([exitCode, text.split('\n').slice(1)]).toEqual([0, [texts.kept(['npm test']), texts.committed('shop-1')]])
  expect([agreed.branch(), agreed.held()]).toEqual([oneCommit, set.set])
  // The check starts, for which this made-up computer has no shell, and nobody is asked again.
  agreed.breaks.isLong = false
  expect((await agreed.gate()).text).toContain(gateTexts.result('npm test', 1, 0, '').split(' after ')[0] ?? '')
  expect(agreed.asked).toEqual([question])

  const declined = shop({}, 'shop-1', [no])
  const refused = await declined.call(set)
  expect([refused.exitCode, refused.text.split('\n').slice(1), declined.branch()]).toEqual([0, [approvalTexts.refused(['npm test'])], ['', 0]])
  expect([await declined.may('npm test'), declined.asked]).toEqual(['refused', [question]])

  const alone = shop({}, 'shop-1', [yes])
  alone.files.set(record, JSON.stringify({ ...(JSON.parse(alone.files.get(record) ?? '') as object), away: { since: '2026-01-02T03:04:05+00:00' } }))
  const kept = await alone.call(set)
  expect([kept.exitCode, kept.text.split('\n').slice(1), alone.branch(), alone.asked]).toEqual([0, [texts.withoutYes(['npm test'])], ['', 0], []])
})

test('a command that has its yes already is committed by the call that sets it, also where the commit failed behind the yes', async () => {
  const set = { set: { gate: 'npm test' } }
  /** Each gives what mends it. */
  const cases: readonly (readonly [string, (desk: ReturnType<typeof shop>) => Promise<() => unknown>])[] = [
    ['a hook refused', async (desk) => {
      desk.git.hooks.set('pre-commit', 'not clean')
      expect((await desk.call(set)).exitCode).toBe(1)
      return () => { desk.git.hooks.clear() }
    }],
    ['another branch', async (desk) => {
      desk.ask('switch', '-c', 'mine')
      expect((await desk.call(set)).exitCode).toBe(1)
      return () => desk.ask('switch', 'shop-1')
    }],
    ['a yes from the session that planned', async (desk) => {
      const branched = desk.files.get(record) ?? ''
      desk.files.set(record, branched.replace('"branch":"shop-1"', '"branch":null'))
      expect((await desk.call({ project: set.set, words: 'Yes.' })).text).toContain(texts.noBranch)
      return () => desk.files.set(record, branched)
    }],
  ]
  for (const [what, before] of cases) {
    const desk = shop({}, 'shop-1', [approvalTexts.yes(1)])
    const mend = await before(desk)
    mend()
    const asked = desk.asked.length
    const made = await desk.call(set)
    expect([what, made.exitCode, made.text.includes(texts.committed('shop-1')), desk.branch()]).toEqual([what, 0, true, oneCommit])
    // Once nothing is left to commit, the answer names the setting alone.
    const again = await desk.call(set)
    expect([what, again.exitCode, again.text.split('\n').length, desk.branch(), desk.asked.length]).toEqual([what, 0, 1, oneCommit, asked])
  }
})

test('a yes that cannot be stored is told apart from those that are', async () => {
  const desk = shop()
  desk.breaks.yesTo = 'npm test'
  const { text } = await desk.call({ project: both, words: 'Yes.' })
  expect(text.startsWith(`${texts.kept(['npm ci'])}\n${texts.keptHere(['npm test'])}\n`)).toBe(true)
  expect(desk.yes().map(({ question }) => question)).toEqual(['npm ci'])
})

test("the person's own change of the file is told where it is committed too, as the file stands on the disk", async () => {
  const desk = shop({ [settings]: '{}' })
  desk.files.set(settings, '{"base":"next"}')
  desk.ask('add', '.claude/orchestra/config.json')
  desk.files.set(settings, '{"base":"later"}')
  const { text, exitCode } = await desk.call({ project: both, words: 'Yes.' })
  expect([exitCode, desk.branch(), desk.held()]).toEqual([0, oneCommit, { base: 'later', ...both }])
  expect(text).toContain(`${texts.committed('shop-1')} ${texts.alsoHeld}`)
})

test('a session that plans keeps the yes alone, and the one that builds commits and asks nothing', async () => {
  const desk = shop({}, null)
  const planned = await desk.call({ project: both, words: 'Approved.' })
  expect([planned.exitCode, desk.branch(), desk.held(), desk.yes().length]).toEqual([0, ['', 0], null, 2])
  expect(planned.text).toContain(texts.noBranch)
  expect(shownIn(desk)).toEqual(['npm ci', 'npm test'].map(texts.noted))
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
  const refused = await desk.call({ project: both, words: 'Yes.' })
  desk.git.hooks.clear()
  desk.breaks.isLate = true
  const slow = await desk.call({ project: both })
  for (const [{ text, exitCode }, words] of [
    [refused, '> not clean'],
    [slow, '> Git needed longer than ten minutes'],
  ] as const) {
    expect([exitCode, text.includes(words)]).toEqual([1, true])
  }
  expect([desk.branch(), desk.held()]).toEqual([['', 0], both])
  desk.breaks.isLate = false
  expect((await desk.call({ project: both })).exitCode).toBe(0)
  expect(desk.branch()).toEqual(oneCommit)
})

test('no script gives a yes, no command with a key is saved, and on another branch the project is left as it is', async () => {
  const input = { project: both, words: 'Yes.' }
  const desk = shop()
  const script = await desk.call(input, { caller: 'person', origin: null })
  expect(script).toEqual({ text: texts.notByScript, exitCode: 1 })
  const key = await desk.call({ ...input, project: { ...both, gate: `NPM_TOKEN=${token} npm test` } })
  expect(key).toEqual({ text: texts.holdsKey, exitCode: 1 })
  expect([desk.yes(), desk.held(), logged(desk), shownIn(desk)]).toEqual([[], null, [], []])
  desk.git.run('/shop', ['switch', '-c', 'mine'])
  const elsewhere = await desk.call(input)
  expect([elsewhere.exitCode, desk.yes().length, desk.held()]).toEqual([1, 2, null])
  expect(elsewhere.text).toContain('Switch back to "shop-1"')
})

test('a command that names a variable for its key is saved either way, and one with a key beside it is not', async () => {
  for (const [value, isSaved] of [
    ['$NPM_TOKEN', true],
    ['"${NPM_TOKEN}"', true],
    ['q8Zr2Lx9Tb4Wm7$NPM_TOKEN', false],
    // A password can hold what looks like the beginning of a variable, or like a whole one.
    ["'$q8Zr2Lx9Tb4Wm7'", false],
    ["'$ZR2lx9t'", false],
    ["'q8$ZR2LX9TB4'", false],
    ["'Tr8!$KQ9'", false],
  ] as const) {
    const gate = `NPM_TOKEN=${value} npm ci`
    for (const input of [{ set: { gate } }, { project: { gate }, words: 'Yes.' }] as readonly JsonObject[]) {
      const desk = shop()
      const { text, exitCode } = await desk.call(input)
      expect([value, exitCode, desk.held()]).toEqual([value, isSaved ? 0 : 1, isSaved ? { gate } : null])
      expect([value, text === texts.holdsKey]).toEqual([value, !isSaved])
    }
  }
})
