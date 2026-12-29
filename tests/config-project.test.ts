// The project's commands that Claude sets: they are committed, and run by the person's answer in the dialog alone.
import { expect, test } from 'claude-code/testing'
import type { JsonObject } from '../mod/core/types.ts'
import { mayRun } from '../mod/io/command-approval.ts'
import { makeScope } from '../mod/io/scope.ts'
import { answerCall } from '../mod/ops/do.ts'
import { makeRegistry } from '../mod/ops/registry.ts'
import { approvalTexts } from '../mod/text/command-approval.ts'
import { configProjectTexts as texts } from '../mod/text/config-project.ts'
import { gateTexts } from '../mod/text/gate.ts'
import { at, callOf, cutAt, data, logged, makeCaller, me, run, withGit, worked } from './caller.ts'
import { standIn } from './engine.ts'
import { makeGit } from './git.ts'

const settings = '/shop/.claude/orchestra/config.json'
const record = `${data}/shop/work.json`
const both = { 'tree.setup': 'npm ci', gate: 'npm test' }
const [yes, no] = [approvalTexts.yes(1), approvalTexts.no(1)]
const them = approvalTexts.yes(2)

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
  /** The commands that a permission rule of the person's denies to `Bash`. */
  const denied: string[] = []
  const engine = standIn($, {
    session: { redact },
    tool: {
      check: ({ tool, input }: { readonly tool: string; readonly input: { readonly command?: string } }) =>
        Promise.resolve({ decision: tool === 'Bash' && denied.includes(input.command ?? '') ? 'deny' : 'ask' }),
    },
    fs: {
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
        const answer = await $.process.run(argv, init)
        return breaks.isLong && argv.includes('status') && !argv.includes('--') ? { ...answer, isStdoutTruncated: true } : answer
      },
    },
  })
  return {
    ...made,
    git,
    ask,
    breaks,
    denied,
    call: (input: JsonObject) => answerCall(engine, makeRegistry(engine), callOf('config', 'coordinator', input), run),
    gate: () => answerCall(engine, makeRegistry(engine), callOf('gate', 'coordinator', {}), run),
    /** The paths the branch changed, and its commits. */
    branch: () => [ask('diff', '--name-only', '-z', 'main', 'shop-1'), ask('rev-list', 'main..shop-1').split('\n').length - 1],
    held: () => JSON.parse(made.files.get(settings) ?? 'null') as unknown,
    yes: () =>
      [...made.files].flatMap(([path, text]) =>
        path.startsWith(`${data}/policies/`) ? [JSON.parse(text) as { question: string }] : [],
      ),
    may: async (command: string) => mayRun(engine, await makeScope(engine, run), command),
  }
}
const oneCommit = ['.claude/orchestra/config.json\0', 1]

const questionOn = (...commands: readonly string[]): string => {
  const { above, entries, below } = approvalTexts.question(commands)
  return `${above}${entries.join('\n')}${below}`
}

test('no words of a call stand for the yes: a command without one is committed, and does not run', async () => {
  for (const [name, input, exitCode, held] of [
    ['in a field of its own', { project: { gate: 'npm test' }, words: 'Yes.' }, 2, null],
    ['beside the settings', { set: { gate: 'npm test' }, words: 'Yes.' }, 2, null],
    ['none', { set: { gate: 'npm test' } }, 0, { gate: 'npm test' }],
  ] as const) {
    const desk = shop()
    const { text, ...said } = await desk.call(input)
    expect([name, said.exitCode, desk.held(), desk.branch()]).toEqual([name, exitCode, held, held === null ? ['', 0] : oneCommit])
    if (held !== null) expect(text.split('\n').slice(1)).toEqual([texts.committed('shop-1'), texts.withoutYes(['npm test'])])
    desk.files.set(settings, JSON.stringify(input.set ?? input.project))
    desk.breaks.isLong = false
    expect([name, await desk.may('npm test'), (await desk.gate()).text.includes('with exit code'), desk.yes()]).toEqual([name, 'unasked', false, []])
  }
})

test('one dialog asks about all commands of a call, which stand in one commit of that file alone', async () => {
  const [format, build] = ['npm run format', 'npm run build']
  const before = { $schema: 'x', gate: [{ command: format, paths: ['src/**'] }] }
  const after = { gate: [...before.gate, { command: build, paths: ['lib/**'] }], 'tree.setup': 'npm ci' }
  const desk = shop({ [settings]: JSON.stringify(before) }, 'shop-1', [approvalTexts.yes(3)])
  // What the file holds without a yes is named beside the settings, and nothing once it has one.
  const last = async () => (await desk.call({})).text.split('\n').at(-1)
  expect(await last()).toBe(texts.withoutYes([format]))
  const { text, exitCode } = await desk.call({ set: after })
  expect([exitCode, desk.branch(), desk.held(), desk.asked.length]).toEqual([0, oneCommit, { $schema: 'x', ...after }, 1])
  expect(text.split('\n').slice(2)).toEqual([texts.committed('shop-1'), texts.kept(['npm ci', format, build])])
  expect(desk.ask('status', '--porcelain', '-z')).toBe(' M a.txt\0A  staged.txt\0')
  expect(desk.yes().map(({ question }) => question)).toEqual(['npm ci', format, build])
  expect(await last()).toMatch(/^tree\.setup: /)
  // Made again, it finds nothing to do.
  expect([(await desk.call({ set: after })).text.split('\n').length, desk.branch(), desk.asked.length]).toEqual([2, oneCommit, 1])
  expect((await desk.call({ set: { keepWorkingFilesDays: 30 } })).text.split('\n')).toHaveLength(1)
})

test("a command that a permission rule of the person's denies is committed, and neither asked about nor run, also with a yes from before", async () => {
  const desk = shop({}, 'shop-1', [yes, yes])
  desk.denied.push('npm test')
  const { text, exitCode } = await desk.call({ set: both })
  expect([exitCode, text.split('\n').slice(2)]).toEqual([
    0,
    [texts.committed('shop-1'), texts.kept(['npm ci']), approvalTexts.barred(['npm test'])],
  ])
  expect(desk.asked).toEqual([questionOn('npm ci')])
  desk.breaks.isLong = false
  expect((await desk.gate()).text).toContain(gateTexts.notRun('npm test', 'barred'))
  desk.denied.push('npm ci')
  expect([await desk.may('npm ci'), desk.asked.length]).toEqual(['barred', 1])
})

test('a command that Claude sets is committed and asked about at once, and while the person is away nobody is asked', async () => {
  const set = { set: { gate: 'npm test' } }
  const question = questionOn('npm test')

  const agreed = shop({}, 'shop-1', [yes])
  const { text, exitCode } = await agreed.call(set)
  expect([exitCode, text.split('\n').slice(1)]).toEqual([0, [texts.committed('shop-1'), texts.kept(['npm test'])]])
  expect([agreed.branch(), agreed.held()]).toEqual([oneCommit, set.set])
  // The check starts, for which this made-up computer has no shell, and nobody is asked again.
  agreed.breaks.isLong = false
  expect((await agreed.gate()).text).toContain(gateTexts.result('npm test', 1, 0, '').split(' after ')[0] ?? '')
  expect(agreed.asked).toEqual([question])

  const declined = shop({}, 'shop-1', [no])
  const refused = await declined.call(set)
  expect([refused.exitCode, refused.text.split('\n').slice(1), declined.branch()]).toEqual([0, [texts.committed('shop-1'), approvalTexts.refused(['npm test'])], oneCommit])
  expect([await declined.may('npm test'), declined.asked]).toEqual(['refused', [question]])

  const alone = shop({}, 'shop-1', [yes])
  alone.files.set(record, JSON.stringify({ ...(JSON.parse(alone.files.get(record) ?? '') as object), away: { since: at } }))
  const kept = await alone.call(set)
  expect([kept.exitCode, kept.text.split('\n').slice(1), alone.branch(), alone.asked]).toEqual([0, [texts.committed('shop-1'), texts.withoutYes(['npm test'])], oneCommit, []])
})

test('a commit that failed is made by the same call later, and nobody is asked twice', async () => {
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
    ['a session without a branch', async (desk) => {
      const branched = desk.files.get(record) ?? ''
      desk.files.set(record, branched.replace('"branch":"shop-1"', '"branch":null'))
      expect([(await desk.call(set)).exitCode, desk.held(), desk.branch()]).toEqual([0, set.set, ['', 0]])
      return () => desk.files.set(record, branched)
    }],
  ]
  for (const [what, before] of cases) {
    const desk = shop({}, 'shop-1', [approvalTexts.yes(1)])
    const mend = await before(desk)
    mend()
    const made = await desk.call(set)
    expect([what, made.exitCode, made.text.includes(texts.committed('shop-1')), desk.branch()]).toEqual([what, 0, true, oneCommit])
    // Once nothing is left to commit, the answer names the setting alone.
    const again = await desk.call(set)
    expect([what, again.exitCode, again.text.split('\n').length, desk.branch(), desk.asked.length]).toEqual([what, 0, 1, oneCommit, 1])
  }
})

test('a yes that cannot be stored is told apart from those that are', async () => {
  const desk = shop({}, 'shop-1', [them])
  desk.breaks.yesTo = 'npm test'
  const { text } = await desk.call({ set: both })
  expect(text.split('\n').slice(-2)).toEqual([texts.kept(['npm ci']), texts.keptHere(['npm test'])])
  expect(desk.yes().map(({ question }) => question)).toEqual(['npm ci'])
})

test("the person's own change of the file is told where it is committed too, as the file stands on the disk", async () => {
  const desk = shop({ [settings]: '{}' })
  desk.files.set(settings, '{"base":"next"}')
  desk.ask('add', '.claude/orchestra/config.json')
  desk.files.set(settings, '{"base":"later"}')
  const { text, exitCode } = await desk.call({ set: both })
  expect([exitCode, desk.branch(), desk.held()]).toEqual([0, oneCommit, { base: 'later', ...both }])
  expect(text).toContain(`${texts.committed('shop-1')} ${texts.alsoHeld}`)
})

test('where Git ignores the file it is written and not committed, and the answer says so', async () => {
  const desk = shop({ '/shop/.gitignore': '.claude/\n' })
  const { text, exitCode } = await desk.call({ set: both })
  expect([exitCode, desk.branch(), desk.held()]).toEqual([0, ['', 0], both])
  expect(text).toContain(texts.ignored)
})

test('a commit that a hook refuses or that takes too long is told, and the same call makes it later', async () => {
  const desk = shop()
  desk.git.hooks.set('pre-commit', 'not clean')
  const refused = await desk.call({ set: both })
  desk.git.hooks.clear()
  desk.breaks.isLate = true
  const slow = await desk.call({ set: both })
  for (const [{ text, exitCode }, words] of [
    [refused, '> not clean'],
    [slow, '> Git needed longer than ten minutes'],
  ] as const) {
    expect([exitCode, text.includes(words)]).toEqual([1, true])
  }
  expect([desk.branch(), desk.held()]).toEqual([['', 0], both])
  desk.breaks.isLate = false
  expect((await desk.call({ set: both })).exitCode).toBe(0)
  expect(desk.branch()).toEqual(oneCommit)
})

test('a command that names a variable for its key is saved, and one with a key beside it is not', async () => {
  for (const [value, isSaved] of [
    [token, false],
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
    const desk = shop()
    const { text, exitCode } = await desk.call({ set: { gate } })
    expect([value, exitCode, desk.held(), logged(desk).length]).toEqual([value, isSaved ? 0 : 1, isSaved ? { gate } : null, isSaved ? 1 : 0])
    expect([value, text === texts.holdsKey]).toEqual([value, !isSaved])
  }
})
