// The reasons for which a landing is refused.
import { expect, test } from 'claude-code/testing'
import { askChecks } from '../mod/ops/landing-checks.ts'
import { makeRegistry } from '../mod/ops/registry.ts'
import { notYetTexts } from '../mod/text/not-yet.ts'
import { landingOf, makeCaller, me, worked } from './caller.ts'

test('the two checks stand in their order, and until they are asked every landing is refused, which nothing passes', async () => {
  const { $ } = makeCaller(worked(me))
  const { scope, agent, item, tree, ownCommits, paths } = await landingOf($)
  const facts = { scope, agent, item, branch: tree.branch, commits: ownCommits, paths, stepPaths: [] }
  const { landingChecks } = makeRegistry($)
  expect(landingChecks.map(({ name, isPassable }) => [name, isPassable])).toEqual([
    ['denied paths', false],
    ['carried changes', false],
  ])
  expect(await Promise.all(landingChecks.map(({ ask }) => ask(facts)))).toEqual([null, null])
  expect(await askChecks($, landingChecks, facts)).toEqual([
    { reason: notYetTexts.step, instead: null, isPassable: false },
  ])
})
