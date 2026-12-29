// The one folder by which a work is found again, and the checkout under which the copies stand.
import { expect, test } from 'claude-code/testing'
import { findFolder, mainCheckoutOf } from '../mod/io/scope.ts'
import { inProject, makeCaller } from './caller.ts'
import { standIn } from './engine.ts'

const files = { '/shop/src/till.ts': '', '/shop/build/own/a.txt': '', '/shop/.gitignore': 'build/\n' }

test('the folder is the top of the checkout, a linked worktree its own, and one that git ignores or without git itself', async () => {
  const { $, made } = inProject(makeCaller({ files, links: { '/short': '/shop/src' } }))
  made.run('/shop', ['worktree', 'add', '-b', 'feat', '/trees/feat'])
  for (const [root, folder] of [
    ['/shop', '/shop'],
    ['/shop/src', '/shop'],
    ['/short', '/shop'],
    ['/trees/feat', '/trees/feat'],
    ['/shop/build/own', '/shop/build/own'],
  ] as const) {
    expect(await findFolder(standIn($, { session: { root: () => Promise.resolve(root) } }))).toBe(folder)
  }
  expect(await findFolder(makeCaller({ root: '/shop/src', files }).$)).toBe('/shop/src')
})

test('the copies stand under the main checkout, from wherever the conversation runs', async () => {
  const { $, made } = inProject(makeCaller())
  made.run('/shop', ['worktree', 'add', '-b', 'feat', '/trees/feat'])
  expect([await mainCheckoutOf($, '/shop'), await mainCheckoutOf($, '/trees/feat')]).toEqual(['/shop', '/shop'])
  expect(await mainCheckoutOf(makeCaller().$, '/shop')).toBe('/shop')
})
