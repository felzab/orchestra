// The reasons for which a landing is refused.
import type { EngineInterface, ProcessRunInit } from 'claude-code'
import { expect, test } from 'claude-code/testing'
import type { LandingCheck, LandingFacts } from '../mod/core/types.ts'
import { carriedCheck } from '../mod/ops/landing-carried.ts'
import { askChecks } from '../mod/ops/landing-checks.ts'
import { deniedCheck } from '../mod/ops/landing-denied.ts'
import { makeRegistry } from '../mod/ops/registry.ts'
import { landingCarriedTexts } from '../mod/text/landing-carried.ts'
import { landingDeniedTexts } from '../mod/text/landing-denied.ts'
import { broken, faultsIn, landingOf, logged, makeCaller, me, shownIn, withGit, worked } from './caller.ts'
import { makeGit } from './git.ts'

/** What a check is asked with where a landing changes these paths, and its steps these. */
async function factsOf(
  $: EngineInterface,
  paths: readonly string[],
  stepPaths: readonly string[] = [],
): Promise<LandingFacts> {
  const { scope, agent, item, tree, ownCommits } = await landingOf($)
  return { scope, agent, item, branch: tree.branch, commits: ownCommits, paths, stepPaths }
}

const saying = (sentence: string | null, isPassable: boolean): LandingCheck => ({
  name: 'planted',
  isPassable,
  ask: () => Promise.resolve(sentence),
})

test("a landing is asked about by the person's rules first and their changes then, which nothing passes, and then whether it was read", () => {
  const { landingChecks } = makeRegistry(makeCaller(worked(me)).$)
  expect(landingChecks.map(({ name, isPassable }) => [name, isPassable])).toEqual([
    ['denied paths', false],
    ['carried changes', false],
    ['whether anybody read this work', true],
    ['whether something in it that matters is still open', true],
  ])
})

test('each check that has a sentence refuses, in the order of the list, and one that breaks is skipped with one fault', async () => {
  const engine = makeCaller(worked(me))
  const { $ } = engine
  const facts = await factsOf($, ['src/till.ts'])
  const checks = [
    saying('First.', true),
    { ...saying(null, false), ask: broken },
    saying(null, true),
    saying('Then.', false),
  ]
  const notes: string[] = []
  expect(await askChecks($, checks, facts, notes)).toEqual([
    { reason: 'First.', instead: null, isPassable: true },
    { reason: 'Then.', instead: null, isPassable: false },
  ])
  expect([faultsIn(engine).length, logged(engine), shownIn(engine).length]).toEqual([1, ['fault'], 1])
  // The answer of the call says so each time, where the person is shown the fault once.
  expect(notes).toEqual([expect.stringContaining('The check "planted" broke and was skipped.')])
})

test('a check that Claude Code broke off lets nothing land behind it, and is no fault', async () => {
  const engine = makeCaller(worked(me))
  const facts = await factsOf(engine.$, ['src/till.ts'])
  const scope = { ...facts.scope, signal: AbortSignal.abort() }
  const checks = [{ ...saying(null, false), ask: broken }]
  await expect(askChecks(engine.$, checks, { ...facts, scope }, [])).rejects.toThrow('planted')
  expect(faultsIn(engine)).toEqual([])
})

test("each path under a deny rule is named by its place in the session's checkout, and none that the steps alone changed", async () => {
  const { $ } = makeCaller(worked(me))
  const answers: Readonly<Record<string, object>> = {
    '/shop/a.txt': { decision: 'deny' },
    '/shop/kept/ä.txt': { decision: 'deny' },
    '/shop/asks.txt': { decision: 'ask', rule: 'Edit(./asks.txt)' },
  }
  const check = ({ input }: { readonly input: { readonly file_path: string } }) =>
    input.file_path === '/shop/fails.txt'
      ? broken()
      : Promise.resolve(answers[input.file_path] ?? { decision: 'allow' })
  const asked = { ...$, tool: { ...$.tool, check } } as unknown as EngineInterface
  const ask = async (paths: readonly string[], stepPaths: readonly string[] = []) =>
    deniedCheck(asked).ask(await factsOf(asked, paths, stepPaths))
  const denied = landingDeniedTexts.denied(['a.txt', 'kept/ä.txt'])
  // A question that fails hides no path that is denied.
  expect(await ask(['fails.txt', 'a.txt', 'free.txt', 'kept/ä.txt'])).toBe(denied)
  await expect(ask(['fails.txt', 'free.txt'])).rejects.toThrow('planted')
  expect(await ask(['asks.txt', 'free.txt'], ['a.txt'])).toBe(null)
})

test("a file with a change of the person's is named, and so is one that git does not know or ignores", async () => {
  const tracked = ['edited', 'gone', 'staged', 'both', 'old', 'same'].map(
    (name) => [`/shop/${name}.txt`, 'was\n'] as const,
  )
  const ignore = ['secret.txt', 'made/', 'thing', 'Config.json'].join('\n')
  const files = { ...worked(me).files, ...Object.fromEntries(tracked), '/shop/.gitignore': ignore }
  const engine = makeCaller({ files })
  const made = makeGit(engine.files)
  const { $ } = withGit(engine, made)
  const run = (...args: readonly string[]) => {
    expect([args, made.run('/shop', args).exitCode]).toEqual([args, 0])
  }
  const write = (...names: readonly string[]) => {
    for (const name of names) engine.files.set(`/shop/${name}`, 'mine\n')
  }
  run('init', '-b', 'main')
  run('add', '-A')
  run('commit', '-m', 'first')
  write('staged.txt', 'both.txt', 'new name.txt')
  engine.files.delete('/shop/old.txt')
  run('add', '-A')
  engine.files.set('/shop/both.txt', 'mine again\n')
  engine.files.delete('/shop/gone.txt')
  write('edited.txt', 'docs/deep/ä [1].txt', 'secret.txt', 'made/x.txt', 'thing', 'notes/plan', 'Config.json')

  const free = ['same.txt', 'made/other.txt', 'docs/deep/b.txt', 'src/till.ts']
  const cases: readonly (readonly [
    paths: readonly string[],
    steps: readonly string[],
    changed: string[],
    unsaved: string[],
    halfStaged?: string[],
  ])[] = [
    [['edited.txt'], [], ['edited.txt'], []],
    [['gone.txt', ...free], [], ['gone.txt'], []],
    // To commit this one by its path would lose what is staged of it.
    [['staged.txt', 'both.txt'], [], ['both.txt', 'staged.txt'], [], ['both.txt']],
    // Both names of a file that was moved.
    [['old.txt', 'new name.txt'], [], ['new name.txt', 'old.txt'], []],
    // In a new folder and in an ignored one, which git names alone: the second of each is in the way of a folder.
    [['docs/deep/ä [1].txt', 'notes/plan/first.txt'], [], [], ['docs/deep/ä [1].txt', 'notes/plan']],
    [['made/x.txt', 'made/x.txt/first.txt'], [], [], ['made/x.txt']],
    // A step changed it, at this call or an earlier one.
    [['src/till.ts'], ['edited.txt'], ['edited.txt'], []],
    [['secret.txt'], [], [], ['secret.txt']],
    // One file on Windows and on macOS.
    [['config.json'], [], [], ['Config.json']],
    // A folder of the landing where the person keeps a file, and a file where they keep a folder.
    [['thing/deep.txt', 'made'], [], [], ['made/', 'thing']],
    [['edited.txt', 'secret.txt'], [], ['edited.txt'], ['secret.txt']],
  ]
  for (const [paths, steps, changed, unsaved, halfStaged = []] of cases) {
    const said = await carriedCheck($).ask(await factsOf($, paths, steps))
    expect([paths, said]).toEqual([paths, landingCarriedTexts.carried(changed, unsaved, halfStaged)])
  }
  expect(await carriedCheck($).ask(await factsOf($, free, free))).toBe(null)
})

test('a link to a folder that stands where the landing has one is named, and nothing is brought behind it', async () => {
  // Git names a junction of Windows as the folder it leads to. The made-up git has a link as macOS and Linux do.
  const engine = makeCaller({
    files: { ...worked(me).files, '/elsewhere/other.txt': 'mine\n' },
    links: { '/shop/mine': '/elsewhere' },
  })
  const run = () => Promise.resolve({ exitCode: 0, stdout: '!! mine/\0', stderr: '' })
  const $ = { ...engine.$, process: { run } } as unknown as EngineInterface
  expect(await carriedCheck($).ask(await factsOf($, ['mine/inner.txt']))).toBe(
    landingCarriedTexts.carried([], ['mine'], []),
  )
})

test("a landing stops where nobody knows whether it would write over a file of the person's", async () => {
  const files = { ...worked(me).files, '/shop/.gitignore': 'made/', '/shop/made/x.txt': 'mine\n' }
  const engine = makeCaller({ files })
  const made = makeGit(engine.files)
  const { $ } = withGit(engine, made)
  const failing = (process: object, fs: object = {}) => ({
    ...$,
    process: { ...$.process, ...process },
    fs: { ...$.fs, ...fs },
  })
  const cut = async (argv: readonly string[], init: ProcessRunInit) => ({
    ...(await $.process.run(argv, init)),
    isStdoutTruncated: true,
  })
  const facts = await factsOf($, ['made/x.txt'])
  // Git refuses the folder, runs out of its time or prints more than comes back, or the disk gives no answer.
  const refused = await carriedCheck($).ask(facts)
  made.run('/shop', ['init', '-b', 'main'])
  const others = [failing({ run: broken }), failing({ run: cut }), failing({}, { exists: broken })]
  const said = await Promise.all(others.map((one) => carriedCheck(one).ask(facts)))
  expect([refused, ...said]).toEqual(Array(4).fill(landingCarriedTexts.unknown))
  expect(logged(engine)).toEqual(Array(4).fill('fault'))
  const scope = { ...facts.scope, signal: AbortSignal.abort() }
  await expect(carriedCheck(failing({ run: broken })).ask({ ...facts, scope })).rejects.toThrow('planted')
})
