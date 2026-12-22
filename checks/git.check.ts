// Holds the made-up git of the tests to the real one: the same steps in a scratch repository and in tests/git.ts end with
// the same exit code and leave the same status. Git's wording is compared nowhere, since it changes with the release.

import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import { makeGit } from '../tests/git.ts'

/** One step in the folder `at` below the repository's own: a file that is written there, or a call of git. */
type Step = { readonly at: string } & (
  { readonly file: string; readonly text: string } | { readonly args: readonly string[] }
)

const shop = ''
const tree = 'tree'
const call = (at: string, ...args: readonly string[]): Step => ({ at, args })
const write = (at: string, file: string, text: string): Step => ({ at, file, text })

const till = (line: string): string => `one\n${line}\nthree\n`

const steps: readonly Step[] = [
  write(shop, 'till.txt', till('two')),
  call(shop, 'add', '-A'),
  call(shop, 'commit', '-m', 'first'),
  // A branch.
  call(shop, 'switch', '-c', 'shop-1'),
  call(shop, 'switch', '-c', 'shop-1'),
  // A worktree, whose changes are its own.
  call(shop, 'worktree', 'add', '-b', 'agent', 'tree'),
  write(tree, 'till.txt', till('the agent')),
  write(tree, 'new.txt', 'new\n'),
  call(shop, 'worktree', 'remove', 'tree'),
  call(tree, 'add', '-A'),
  call(tree, 'commit', '-m', 'agent'),
  // A merge that meets a conflict, in the worktree as a landing makes it, and its end.
  write(shop, 'till.txt', till('the session')),
  call(shop, 'commit', '-am', 'session'),
  call(tree, 'merge', '--no-ff', '--no-edit', 'shop-1'),
  call(tree, 'merge', '--abort'),
  call(tree, 'merge', '--no-ff', '--no-edit', 'shop-1'),
  write(tree, 'till.txt', till('both')),
  call(tree, 'add', 'till.txt'),
  call(tree, 'commit', '--no-edit'),
  call(shop, 'merge', '--no-ff', '--no-edit', 'agent'),
  // A revert of it, which needs the parent it goes back to.
  call(shop, 'revert', '--no-edit', 'HEAD'),
  call(shop, 'revert', '--no-edit', '-m', '1', 'HEAD'),
]

test('the made-up git of the tests answers as the real one does', () => {
  const folder = mkdtempSync(join(tmpdir(), 'orchestra-git-'))
  try {
    // No setting of the machine reaches it: an empty file stands for the person's, and the system's is not read.
    const none = join(folder, 'no-settings')
    writeFileSync(none, '')
    const env: NodeJS.ProcessEnv = { ...process.env, GIT_CONFIG_GLOBAL: none, GIT_CONFIG_NOSYSTEM: '1' }
    for (const name of ['GIT_DIR', 'GIT_WORK_TREE', 'GIT_INDEX_FILE']) Reflect.deleteProperty(env, name)
    const root = join(folder, 'shop')
    const real = (at: string, args: readonly string[]) => {
      const { status, stdout } = spawnSync('git', args, { cwd: join(root, at), env, encoding: 'utf8' })
      return { exitCode: status, stdout }
    }
    const settings = [
      ['user.name', 'Ada'],
      ['user.email', 'ada@localhost'],
      ['core.autocrlf', 'false'],
    ] as const
    assert.equal(spawnSync('git', ['init', '-b', 'main', root], { env }).status, 0, 'git makes the scratch repository')
    for (const setting of settings) assert.equal(real(shop, ['config', ...setting]).exitCode, 0)

    const files = new Map<string, string>()
    const madeUp = makeGit(files)
    const folderOf = (at: string): string => (at === '' ? '/shop' : `/shop/${at}`)
    madeUp.run('/shop', ['init', '-b', 'main'])

    for (const [index, step] of steps.entries()) {
      const { at } = step
      let codes: readonly (number | null)[] = []
      if ('args' in step) codes = [madeUp.run(folderOf(at), step.args).exitCode, real(at, step.args).exitCode]
      else {
        files.set(`${folderOf(at)}/${step.file}`, step.text)
        writeFileSync(join(root, at, step.file), step.text)
      }
      const said = `step ${String(index + 1)}, ${JSON.stringify(step)}`
      assert.equal(codes[0], codes[1], `${said}: the exit code`)
      for (const place of madeUp.checkouts().map(({ path }) => path.slice('/shop/'.length))) {
        const status = ['status', '--porcelain']
        assert.equal(madeUp.run(folderOf(place), status).stdout, real(place, status).stdout, `${said}: the status`)
      }
    }
  } finally {
    rmSync(folder, { recursive: true, force: true })
  }
})
