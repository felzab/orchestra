// The reasons for which a landing is refused.
import type { EngineInterface } from 'claude-code'
import { expect, test } from 'claude-code/testing'
import type { LandingCheck, LandingFacts } from '../mod/core/types.ts'
import { askChecks } from '../mod/ops/landing-checks.ts'
import { deniedCheck } from '../mod/ops/landing-denied.ts'
import { makeRegistry } from '../mod/ops/registry.ts'
import { landingDeniedTexts } from '../mod/text/landing-denied.ts'
import { broken, faultsIn, landingOf, logged, makeCaller, me, shownIn, worked } from './caller.ts'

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
  expect(await askChecks($, checks, facts)).toEqual([
    { reason: 'First.', instead: null, isPassable: true },
    { reason: 'Then.', instead: null, isPassable: false },
  ])
  expect([faultsIn(engine).length, logged(engine), shownIn(engine).length]).toEqual([1, ['fault'], 1])
  expect(await askChecks($, [saying(null, true)], facts)).toEqual([])
})

test('a check that Claude Code broke off lets nothing land behind it, and is no fault', async () => {
  const engine = makeCaller(worked(me))
  const facts = await factsOf(engine.$, ['src/till.ts'])
  const scope = { ...facts.scope, signal: AbortSignal.abort() }
  const checks = [{ ...saying(null, false), ask: broken }]
  await expect(askChecks(engine.$, checks, { ...facts, scope })).rejects.toThrow('planted')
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
