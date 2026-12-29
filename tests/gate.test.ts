// The operation `gate`: which commands run, what becomes of their results, and what they say of a commit.
import type { ProcessSpawnRequest } from 'claude-code'
import { expect, test } from 'claude-code/testing'
import type { Answer, JsonObject, JsonValue } from '../mod/core/types.ts'
import { makeScope } from '../mod/io/scope.ts'
import { answerCall } from '../mod/ops/do.ts'
import { gateStand } from '../mod/ops/gate-stand.ts'
import { makeRegistry } from '../mod/ops/registry.ts'
import { gateTexts } from '../mod/text/gate.ts'
import { at, callOf, cutAt, data, held, logged, makeCaller, me, run, withGit, worked } from './caller.ts'
import { standIn } from './engine.ts'
import { makeGit } from './git.ts'

const settings = '/shop/.claude/orchestra/config.json'
const log = `${data}/shop/log/0001.jsonl`
const till = 'make till'
const books = 'make books'
const twoProjects = [
  { command: till, paths: ['till/**'] },
  { command: books, paths: ['books/**'] },
]

const lineOf = (kind: string, fields: JsonObject, session = 'shop-1'): string =>
  JSON.stringify({ at, kind, session, conversation: me, ...fields })
/** A gate in which these commands ended so. */
const gated = (codes: Readonly<Record<string, number>>, session?: string, commit = 'c0'): string => {
  const commands = Object.entries(codes).map(([command, exitCode]) => ({ command, exitCode, seconds: 1, output: 'o' }))
  return lineOf('gateRan', { commit, commands }, session)
}

interface Shop {
  /** The paths the session changed, each in a commit of its own. */
  readonly changes?: readonly string[]
  /** The value of `gate` in the project's file, or the whole text of that file. */
  readonly gate?: JsonValue
  readonly file?: string
  /** The lines of the log, for the commits of `changes`. */
  readonly lines?: (commits: readonly string[]) => readonly string[]
  /** What a command prints, where it is not one short line. */
  readonly prints?: string
  /** The exit code of each command, where it is another than 0. */
  readonly codes?: Readonly<Record<string, number>>
  readonly answers?: readonly string[]
  /** The command that a permission rule of the person's denies to `Bash`. */
  readonly denied?: string
}

/** The session's checkout, on its branch, with this check and this log. */
function shop({ changes = [], gate, file, lines = () => [], prints, codes = {}, answers = ['Run them'], denied }: Shop) {
  const given = worked(me, cutAt('0a1b2c3'))
  const text = file ?? (gate === undefined ? undefined : JSON.stringify({ gate }))
  const files = {
    ...given.files,
    ...(text === undefined ? {} : { [settings]: text }),
  }
  const made = makeCaller({ ...given, answers, files })
  const git = makeGit(made.files)
  for (const args of [
    ['init', '-b', 'main'],
    ['add', '-A'],
    ['commit', '-m', 'first'],
    ['switch', '-c', 'shop-1'],
  ]) {
    expect([args, git.run('/shop', args).exitCode]).toEqual([args, 0])
  }
  const change = (path: string): string => {
    made.files.set(`/shop/${path}`, 'one\n')
    for (const args of [['add', path], ['commit', '-m', path]]) git.run('/shop', args)
    return git.commitOf('shop-1') ?? ''
  }
  const record = `${data}/shop/work.json`
  const setBeginning = (commit: string): void => {
    made.files.set(record, (made.files.get(record) ?? '').replace(/(?<="beganAt": ?")[^"]*/, commit))
  }
  setBeginning(git.commitOf('main') ?? '')
  const written = lines(changes.map(change))
  if (written.length > 0) made.files.set(log, written.map((line) => `${line}\n`).join(''))
  const { $ } = withGit(made, git)
  const started: { command: string; cwd: string | undefined }[] = []
  /** What happens while a command runs. */
  const during = { do: () => undefined as unknown }
  const spawn = ({ argv, cwd }: ProcessSpawnRequest) => {
    const command = argv.at(-1) ?? ''
    started.push({ command, cwd })
    during.do()
    const parts = [
      { done: false, value: { stream: 'stdout', text: prints ?? `output of ${command}\n` } },
      { done: true, value: { code: codes[command] ?? 0, signal: null } },
    ]
    return { next: () => Promise.resolve(parts.shift()), return: () => Promise.resolve({ done: true }) }
  }
  const engine = standIn($, {
    process: { spawn },
    settings: { read: () => Promise.resolve({}) },
    tool: {
      check: ({ input }: { readonly input: { readonly command?: string } }) =>
        Promise.resolve({ decision: denied !== undefined && input.command === denied ? 'deny' : 'ask' }),
    },
  })
  return {
    ...made,
    git,
    change,
    setBeginning,
    written,
    /** Gives the project another check, by a commit. */
    set: (value: JsonValue): void => {
      made.files.set(settings, JSON.stringify({ gate: value }))
      for (const args of [['add', '-A'], ['commit', '-m', 'settings']]) git.run('/shop', args)
    },
    started,
    during,
    commands: () => started.map(({ command }) => command),
    stand: async (commit = git.commitOf('shop-1') ?? '', kind: 'build' | 'question' = 'build') =>
      gateStand(engine, await makeScope(engine, run), { folder: `${data}/shop`, kind, commit }),
    call: (): Promise<Answer> => answerCall(engine, makeRegistry(engine), callOf('gate', 'coordinator'), run),
    override: (reason: string): Promise<Answer> => answerCall(engine, makeRegistry(engine), callOf('override', 'coordinator', { reason }), run),
    /** The last line of the log, where a gate wrote it. */
    line: (): JsonObject | null => {
      const last = JSON.parse((made.files.get(log) ?? 'null').trim().split('\n').at(-1) ?? 'null') as JsonObject | null
      return last?.kind === 'gateRan' ? last : null
    },
  }
}

test("the one command runs at each gate in the session's checkout, and the log and the answer hold what came of it", async () => {
  const made = shop({ gate: till, answers: ['Run it'] })
  for (const time of [1, 2]) {
    const { text, exitCode } = await made.call()
    expect(exitCode).toBe(0)
    const line = made.line() as unknown as { commit: string; commands: { output: string }[] }
    const output = line.commands[0]?.output ?? ''
    expect(line).toMatchObject({
      commit: made.git.commitOf('shop-1'),
      commands: [{ command: till, exitCode: 0, seconds: 0 }],
    })
    expect(made.files.get(output)).toBe('output of make till\n')
    expect(text).toContain(line.commit)
    expect(text).toContain(output)
    expect(made.started).toEqual(Array.from({ length: time }, () => ({ command: till, cwd: '/shop' })))
  }
})

test('of a list each command runs whose paths cover what the session changed since it last passed itself', async () => {
  const passed = { [till]: 0, [books]: 0 }
  const both = ['till/a.ts', 'books/b.ts']
  const cases: readonly (readonly [string, readonly string[], Shop['lines'], readonly string[]])[] = [
    ['nothing ran yet, and one project changed', ['till/a.ts'], undefined, [till]],
    ['both passed since', both, ([, last]) => [gated(passed, undefined, last)], []],
    ['both passed before the last change', both, ([first]) => [gated(passed, undefined, first)], [books]],
    ['another command passed since', both, ([, last]) => [gated({ [till]: 1, [books]: 0 }, undefined, last)], [till]],
    ['a command of another text passed', ['till/a.ts'], ([last]) => [gated({ 'make all': 0 }, undefined, last)], [till]],
    ['it passed in an earlier session', ['till/a.ts'], ([last]) => [gated(passed, 'shop-0', last)], []],
    ['it passed on a commit that is none of the session', ['till/a.ts'], () => [gated(passed)], [till]],
    ['a line that cannot be read', [], () => [gated(passed), '{"kind":"gateRan"'], [till, books]],
  ]
  for (const [name, changes, lines, expected] of cases) {
    const made = shop({ gate: twoProjects, changes, ...(lines === undefined ? {} : { lines }) })
    const { text, exitCode } = await made.call()
    expect([name, exitCode, made.commands()]).toEqual([name, 0, expected])
    if (expected.length > 0) continue
    // A line would say that something had passed.
    expect(text).toBe(gateTexts.nothingDue)
    expect(made.files.get(log)).toBe(made.written.map((line) => `${line}\n`).join(''))
  }

  // What stood before the session began is not its change, and where nobody can tell the beginning any path may be one.
  const before = shop({ gate: twoProjects })
  before.setBeginning(before.change('books/before.ts'))
  expect(await before.call()).toEqual({ text: gateTexts.nothingDue, exitCode: 0 })
  before.setBeginning('0a1b2c3')
  expect([(await before.call()).exitCode, before.commands()]).toEqual([0, [till, books]])
})

test('the check has passed on a commit where its newest run there did, or where nothing of a list is due or failed', async () => {
  const due = { kind: 'due', commands: [till] }
  const failed = { kind: 'failed', command: till, exitCode: 1 }
  const elsewhere = gated({ [till]: 1 }, 'shop-1', 'c9')
  const cases: readonly (readonly [string, JsonValue, (commit: string) => readonly string[], object])[] = [
    ['one that never ran', till, () => [], due],
    ['one that passed on another commit', till, () => [gated({ [till]: 0 }, 'shop-1', 'c9')], due],
    ['one that passed here and failed on another commit', till, (here) => [gated({ [till]: 0 }, 'shop-1', here), elsewhere], { kind: 'passed' }],
    ['one that failed and then passed', till, (here) => [1, 0].map((code) => gated({ [till]: code }, 'shop-1', here)), { kind: 'passed' }],
    ['one that passed and then failed', till, (here) => [0, 1].map((code) => gated({ [till]: code }, 'shop-1', here)), failed],
    ['another command that passed', till, (here) => [gated({ [books]: 0 }, 'shop-1', here)], due],
    ['a list of which one is due', twoProjects, () => [], due],
    ['a list of which one failed here', twoProjects, (here) => [gated({ [till]: 1 }, 'shop-1', here)], failed],
    ['a list of which one failed on another commit', twoProjects, () => [elsewhere], due],
    [
      'a list that names the failed one no longer',
      twoProjects.filter(({ command }) => command === books),
      (here) => [gated({ [till]: 1 }, 'shop-1', here)],
      { kind: 'passed' },
    ],
    ['a list of which nothing is due', twoProjects, (here) => [gated({ [till]: 0 }, 'shop-1', here)], { kind: 'passed' }],
    ['a log that cannot be read', till, (here) => [gated({ [till]: 0 }, 'shop-1', here), '{'], { kind: 'unsure', told: [expect.stringContaining(log)] }],
  ]
  for (const [name, gate, lines, stand] of cases) {
    expect([name, await shop({ gate, changes: ['till/a.ts'], lines: ([here = '']) => lines(here) }).stand()]).toEqual([name, stand])
  }
  expect(await shop({ file: '{"gate": 7}' }).stand()).toEqual({ kind: 'unsure', told: [expect.stringContaining(settings)] })
  expect(await shop({}).stand()).toEqual({ kind: 'notAsked' })
  expect(await shop({ gate: till }).stand(undefined, 'question')).toEqual({ kind: 'notAsked' })
})

test('nothing runs while files of the work are in no commit, unless the person leaves a change of theirs as it is', async () => {
  const made = shop({ gate: till, answers: ['Run it'] })
  const record = `${data}/shop/work.json`
  made.files.set(record, (made.files.get(record) ?? '').replace('"carried":[]', '"carried":["note.txt"]'))
  const commit = made.git.commitOf('shop-1') ?? ''
  for (const path of ['note.txt', 'till.ts']) made.files.set(`/shop/${path}`, 'one\n')
  const { text, exitCode } = await made.call()
  expect([exitCode, made.commands(), made.line()]).toEqual([1, [], null])
  expect(text).toContain(gateTexts.uncommitted(['till.ts']))
  expect(await made.stand(commit)).toEqual({ kind: 'due', commands: [till] })

  // Of a list nothing is due before they are committed, which the answer says.
  const listed = shop({ gate: twoProjects })
  listed.files.set('/shop/till/a.ts', 'one\n')
  const said = await listed.call()
  expect([said.exitCode, listed.commands()]).toEqual([0, []])
  expect(said.text).toBe(`${gateTexts.nothingDue}\n\nThese files are in no Git commit, so that says nothing of them: \`till/a.ts\`. Commit what belongs to this work, and call "gate" again.`)

  // What the person had left in no commit before the session keeps nothing.
  made.files.delete('/shop/till.ts')
  expect([(await made.call()).exitCode, await made.stand(commit)]).toEqual([0, { kind: 'passed' }])

  // A tracked file cannot be ignored, so the way past it is theirs to give.
  const kept = shop({ gate: till, answers: ['Run it'] })
  kept.files.set('/shop/till.ts', 'one\n')
  expect((await kept.call()).exitCode).toBe(1)
  await kept.override('The person said that their change stays as it is.')
  const passed = await kept.call()
  expect([passed.exitCode, await kept.stand(kept.git.commitOf('shop-1') ?? '')]).toEqual([0, { kind: 'passed' }])
})

test('a project without a check is told so, and one whose check cannot be read never passes for one without', async () => {
  const none = shop({})
  expect(await none.call()).toEqual({ text: gateTexts.notSet, exitCode: 0 })
  for (const file of ['{"gate": "make ti', '{"gate": 7}']) {
    const { text, exitCode } = await shop({ file }).call()
    expect([exitCode, text.includes(settings)]).toEqual([1, true])
  }
})

test('a command that fails keeps none behind it from running, and the answer names it with its code and its output', async () => {
  const made = shop({ gate: twoProjects, changes: ['till/a.ts', 'books/b.ts'], codes: { [till]: 3 } })
  const { text, exitCode } = await made.call()
  expect(exitCode).toBe(1)
  const { commands } = made.line() as unknown as { commands: { output: string }[] }
  expect(commands).toMatchObject([
    { command: till, exitCode: 3 },
    { command: books, exitCode: 0 },
  ])
  expect(text).toContain(gateTexts.result(till, 3, 0, commands[0]?.output ?? ''))
  expect(text).toContain('> output of make till')
  expect(text).not.toContain('> output of make books')
})

test('a command that passed is called slower from a minute on, where it took twice as long as the last time it passed', async () => {
  const ranFor = (seconds: number, exitCode = 0): string =>
    lineOf('gateRan', { commit: 'c0', commands: [{ command: till, exitCode, seconds, output: 'o' }] })
  for (const [lines, seconds, code, said] of [
    [[ranFor(30)], 60, 0, 'after 60 seconds, 30 when it last passed. '],
    [[ranFor(29)], 59, 0, 'after 59 seconds. '],
    [[ranFor(150)], 300, 0, 'after 300 seconds, 150 when it last passed. '],
    [[ranFor(150)], 299, 0, 'after 299 seconds. '],
    // A run that failed may have ended early, so it is neither compared nor compared with.
    [[ranFor(150), ranFor(1, 1)], 299, 0, 'after 299 seconds. '],
    [[ranFor(150), ranFor(400, 1)], 300, 0, 'after 300 seconds, 150 when it last passed. '],
    [[ranFor(30)], 60, 1, 'after 60 seconds. '],
    [[], 60, 0, 'after 60 seconds. '],
  ] as const) {
    const made = shop({ gate: till, changes: ['till/a.ts'], lines: () => lines, codes: { [till]: code }, answers: ['Run it'] })
    made.during.do = () => made.$.clock.sleep(seconds * 1000)
    expect((await made.call()).text).toContain(`with exit code ${String(code)} ${said}`)
  }
})

test('a line of minified code reaches the answer by its first 300 characters alone, and the file holds it whole', async () => {
  const prints = `short\n${'\u{1F9FE}'.repeat(5000)}\n`
  const made = shop({ gate: till, prints, codes: { [till]: 1 }, answers: ['Run it'] })
  const { text } = await made.call()
  expect(text).toContain(`> short\n> ${'\u{1F9FE}'.repeat(300)} [cut here]`)
  expect(text.length).toBeLessThan(2000)
  expect([...made.files.values()]).toContain(prints)
})

test('a command nobody allowed is named, in the line only beside one that ran, and the person is asked once', async () => {
  const changes = ['till/a.ts', 'books/b.ts']
  const made = shop({ gate: twoProjects, changes, answers: [] })
  const { text, exitCode } = await made.call()
  expect([exitCode, made.commands(), made.asked.length, logged(made)]).toEqual([1, [], 1, []])
  for (const command of [till, books]) expect(text).toContain(gateTexts.notRun(command, 'unasked'))

  // One that was allowed before runs all the same.
  const half = shop({ gate: till, changes, answers: ['Run it'] })
  await half.call()
  half.set([...twoProjects].reverse())
  half.files.delete(log)
  const answer = await half.call()
  expect([answer.exitCode, half.commands()]).toEqual([1, [till, till]])
  expect(half.line()).toMatchObject({ commands: [{ command: till, exitCode: 0 }] })
  expect(answer.text).toContain(gateTexts.notRun(books, 'unasked'))

  // A no from before opens no dialog, so the person is still asked about the command behind it.
  const refused = shop({ gate: till, changes, answers: ['Do not run it', 'Run it'] })
  await refused.call()
  refused.set(twoProjects)
  const later = await refused.call()
  expect(later.text).toContain(gateTexts.notRun(till, 'refused'))
  expect([later.exitCode, refused.commands()]).toEqual([1, [books]])
  // Nothing waits for one the person said no to, and one beside it stays due.
  expect(await refused.stand()).toEqual({ kind: 'notAsked', refused: [till] })
  refused.files.delete(log)
  expect(await refused.stand()).toEqual({ kind: 'due', commands: [books] })
})

test("a command that a permission rule of the person's denies does not run, and nothing waits for it", async () => {
  const made = shop({ gate: twoProjects, changes: ['till/a.ts', 'books/b.ts'], answers: ['Run it'], denied: till })
  const { text, exitCode } = await made.call()
  expect([exitCode, made.commands(), made.asked.length]).toEqual([1, [books], 1])
  expect(text).toContain(gateTexts.notRun(till, 'barred'))
  expect(await made.stand()).toEqual({ kind: 'notAsked', refused: [till] })
})

test('nothing runs on another branch or without an open session, and the answer says why', async () => {
  const elsewhere = shop({ gate: till })
  elsewhere.git.run('/shop', ['switch', 'main'])
  const ended = shop({ gate: till })
  const record = `${data}/shop/work.json`
  ended.files.set(
    record,
    (ended.files.get(record) ?? '').replace('"end":null,"way"', '"end":"2026-01-03T03:04:05+00:00","way"'),
  )
  const cases = [
    [elsewhere, ['"main"', '"shop-1"']],
    [ended, ['"open"']],
  ] as const
  for (const [made, words] of cases) {
    const { text, exitCode } = await made.call()
    expect([exitCode, made.started, words.filter((word) => !text.includes(word))]).toEqual([1, [], []])
  }
})

test('a result the log does not hold is no pass: another conversation took the folder, or the log is held', async () => {
  const taken = shop({ gate: till, answers: ['Run it'] })
  taken.during.do = () => taken.files.set(held, JSON.stringify({ conversation: 'another', title: null, work: 'shop' }))
  const shut = shop({ gate: till, lines: () => [lineOf('away', { isOn: false })], answers: ['Run it'] })
  shut.holdFile(log, 'EBUSY', 1000)
  const cases = [
    [taken, 'another conversation took this folder'],
    [shut, log],
  ] as const
  for (const [made, word] of cases) {
    const { text, exitCode } = await made.call()
    expect([exitCode, made.commands(), made.line()]).toEqual([1, [till], null])
    expect(text).toContain('passed with exit code 0')
    expect(text).toContain(word)
  }
})
