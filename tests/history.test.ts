// Whether a folder has git, by the one function that the order and the dispatch ask.
import type { EngineInterface } from 'claude-code'
import { expect, test } from 'claude-code/testing'
import { historyOf } from '../mod/io/history.ts'
import { makeCaller } from './caller.ts'

const detecting = (copy: unknown): EngineInterface =>
  ({ ...makeCaller().$, vcs: { detect: () => Promise.resolve(copy) } }) as unknown as EngineInterface

const copy = { vcs: 'git', root: '/shop', mainRoot: '/shop', revision: '0a1b2c3', branch: 'shop-1' }

test('a folder has git where Claude Code finds a checkout of it, and a linked worktree names its main one', async () => {
  const found = { git: 'yes', mainCheckout: null, branch: 'shop-1', commit: '0a1b2c3' }
  expect(await historyOf(detecting(copy), '/shop')).toEqual(found)
  expect(await historyOf(detecting({ ...copy, mainRoot: '/main' }), '/shop')).toEqual({
    ...found,
    mainCheckout: '/main',
  })
  expect(await historyOf(detecting({ ...copy, branch: null, revision: null }), '/shop')).toEqual({
    ...found,
    branch: null,
    commit: null,
  })
})

test('a folder without a checkout, or with one of another system, has none', async () => {
  for (const other of [null, { ...copy, vcs: 'jj' }]) {
    expect(await historyOf(detecting(other), '/shop')).toEqual({ git: 'no', outer: null, hasRepository: false })
  }
})
