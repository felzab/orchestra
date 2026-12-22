// The reasons for which a landing is refused.
import type { EngineInterface } from 'claude-code'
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

test("a landing is asked about by the person's rules first and their changes then, and nothing passes either", () => {
  const { landingChecks } = makeRegistry(makeCaller(worked(me)).$)
  expect(landingChecks.map(({ name, isPassable }) => [name, isPassable])).toEqual([
    ['denied paths', false],
    ['carried changes', false],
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

test("each path under a deny rule is named, and none that the project's steps alone changed", async () => {
  const { $ } = makeCaller(worked(me))
  const check = ({ input }: { readonly input: { readonly file_path: string } }) =>
    Promise.resolve({ decision: input.file_path.endsWith('.txt') ? 'deny' : 'allow' })
  const asked = { ...$, tool: { ...$.tool, check } } as unknown as EngineInterface
  const ask = async (paths: readonly string[], stepPaths: readonly string[]) =>
    deniedCheck(asked).ask(await factsOf(asked, paths, stepPaths))
  expect(await ask(['a.txt', 'kept/ä.txt'], ['made.txt'])).toBe(landingDeniedTexts.denied(['a.txt', 'kept/ä.txt']))
  expect(await ask([], ['made.txt'])).toBe(null)
})

test("a file with a change of the person's is named, and so is an ignored one that the landing would write over", async () => {
  const tracked = ['edited', 'gone', 'staged', 'both', 'old', 'same'].map(
    (name) => [`/shop/${name}.txt`, 'was\n'] as const,
  )
  const ignore = ['secret.txt', 'made/', 'thing'].join('\n')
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
  write('edited.txt', 'docs/deep/ä [1].txt', 'secret.txt', 'made/x.txt', 'thing', 'notes/plan')

  const free = ['same.txt', 'made/other.txt', 'docs/deep/b.txt', 'src/till.ts']
  const cases: readonly (readonly [
    paths: readonly string[],
    steps: readonly string[],
    changed: string[],
    ignored: string[],
  ])[] = [
    [['edited.txt'], [], ['edited.txt'], []],
    [['gone.txt', ...free], [], ['gone.txt'], []],
    [['staged.txt', 'both.txt'], [], ['both.txt', 'staged.txt'], []],
    // Both names of a file that was moved.
    [['old.txt', 'new name.txt'], [], ['new name.txt', 'old.txt'], []],
    // In a new folder, which git names alone unless it is asked for each file: the second is in the way of a folder.
    [['docs/deep/ä [1].txt'], [], ['docs/deep/ä [1].txt'], []],
    [['notes/plan/first.txt'], [], ['notes/plan'], []],
    // A step changed it, at this call or an earlier one.
    [['src/till.ts'], ['edited.txt'], ['edited.txt'], []],
    [['secret.txt', 'made/x.txt'], [], [], ['made/x.txt', 'secret.txt']],
    // A folder of the landing where the person keeps a file, and a file where they keep a folder.
    [['thing/deep.txt', 'made'], [], [], ['made/', 'thing']],
    [['edited.txt', 'secret.txt'], [], ['edited.txt'], ['secret.txt']],
  ]
  for (const [paths, steps, changed, ignored] of cases) {
    const said = await carriedCheck($).ask(await factsOf($, paths, steps))
    expect([paths, said]).toEqual([paths, landingCarriedTexts.carried(changed, ignored)])
  }
  expect(await carriedCheck($).ask(await factsOf($, free, free))).toBe(null)
})
