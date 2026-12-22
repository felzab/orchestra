// Holds the made-up git of the tests to the real one: the same steps in a scratch repository and in tests/git.ts end with
// the same exit code and leave the same status, and what a program reads of an answer is the same. Git's wording is
// compared nowhere, since it changes with the release.

import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import { makeGit } from '../tests/git.ts'

/**
 * One step in the folder `at` below the repository's own: a file that is written there, or a call of git with `stdin`,
 * whose output is compared where it is made for a program to read.
 */
type Step = { readonly at: string } & (
  | { readonly file: string; readonly text: string }
  | { readonly args: readonly string[]; readonly isRead?: true; readonly stdin?: string }
)

const shop = ''
const tree = 'tree'
const call = (at: string, ...args: readonly string[]): Step => ({ at, args })
const read = (at: string, ...args: readonly string[]): Step => ({ at, args, isRead: true })
const feed = (at: string, paths: readonly string[], ...args: readonly string[]): Step => ({
  at,
  args: ['add', ...args, '--pathspec-from-file=-', '--pathspec-file-nul'],
  stdin: paths.map((path) => `${path}\0`).join(''),
})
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
  // A commit by a list of paths, without what is left out.
  write(shop, 'mine.txt', 'mine\n'),
  write(shop, 'my.key', 'key\n'),
  read(shop, 'ls-files', '--others', '--exclude-standard'),
  feed(shop, [':/', ':(exclude,top,literal)my.key', ':(exclude,top,literal)tree'], '-A'),
  read(shop, 'ls-files'),
  call(shop, 'commit', '-m', 'mine\n\nWith a body.'),
  write(shop, 'more.txt', 'more\n'),
  feed(shop, ['more.txt', ':(exclude,top,literal)my.key'], '-A', '--ignore-errors'),
  feed(shop, ['none.txt'], '-A'),
  call(shop, 'read-tree', '--empty'),
  call(shop, 'reset'),
  // What a program reads of the changes and of the commits.
  write(shop, 'till.txt', 'zero\none\nthree\nfour\n'),
  write(shop, 'mine.txt', 'a\0b\n'),
  read(shop, 'ls-files', '--others', '--exclude-standard'),
  read(shop, 'ls-files', '--others', '--exclude-standard', '-z'),
  read(shop, 'diff', '--numstat', 'HEAD'),
  read(shop, 'diff', '--numstat', '-z', 'HEAD~2', 'HEAD'),
  read(shop, 'diff', '--name-only', 'HEAD~1', 'HEAD'),
  call(shop, 'diff', '--numstat', 'nowhere'),
  read(shop, 'log', '-1', '--format=%s%x00%B%x00'),
  read(shop, 'log', '--format=%H %P%n%s', 'HEAD~2..HEAD'),
  read(shop, 'log', '-z', '--format=%B', 'HEAD~2..HEAD'),
  call(shop, 'log', '--format=%H', 'nowhere'),
  // Settings of two scopes.
  read(shop, 'config', '--show-scope', '--get-all', 'core.hooksPath'),
  call(shop, 'config', '--global', 'core.hooksPath', 'hooks-of-all'),
  read(shop, 'config', '--show-scope', '--get-all', 'core.hooksPath'),
  call(shop, 'config', 'core.hooksPath', 'hooks-of-shop'),
  read(shop, 'config', '--show-scope', '--get-all', 'core.hooksPath'),
  read(shop, 'config', '--get', 'core.hooksPath'),
  read(shop, 'config', '--global', '--get', 'core.hooksPath'),
  // A remote.
  read(shop, 'remote'),
  call(shop, 'ls-remote', '--heads', 'origin'),
  call(shop, 'push', 'origin', 'main'),
  call(shop, 'remote', 'get-url', 'origin'),
  call(shop, 'remote', 'add', 'origin', '../origin.git'),
  call(shop, 'remote', 'add', 'origin', '../origin.git'),
  read(shop, 'remote'),
  read(shop, 'remote', 'get-url', 'origin'),
  call(shop, 'push', 'origin', 'main'),
  call(shop, 'push', '-u', 'origin', 'shop-1'),
  call(shop, 'push', 'origin', 'nowhere'),
  read(shop, 'ls-remote', '--heads', 'origin'),
  read(shop, 'ls-remote', '--heads', 'origin', 'shop-1'),
  read(shop, 'ls-remote', '--heads', 'origin', 'nowhere'),
  read(shop, 'symbolic-ref', '--quiet', 'refs/remotes/origin/HEAD'),
  call(shop, 'symbolic-ref', 'refs/remotes/origin/HEAD'),
  call(shop, 'remote', 'set-head', 'origin', 'nowhere'),
  call(shop, 'remote', 'set-head', 'origin', 'main'),
  read(shop, 'symbolic-ref', '--quiet', 'refs/remotes/origin/HEAD'),
  read(shop, 'symbolic-ref', '--quiet', '--short', 'refs/remotes/origin/HEAD'),
  read(shop, 'symbolic-ref', '--short', 'HEAD'),
  read(shop, 'rev-parse', '--abbrev-ref', 'origin/HEAD'),
  read(shop, 'rev-parse', '--verify', '--quiet', 'origin/shop-1'),
  read(shop, 'rev-parse', '--verify', '--quiet', 'refs/heads/main'),
  read(shop, 'for-each-ref', '--format=%(refname)', 'refs/heads', 'refs/remotes'),
  read(shop, 'for-each-ref', '--format=%(refname)', 'refs/heads'),
  call(shop, 'push', 'origin', '--delete', 'shop-1'),
  call(shop, 'push', 'origin', '--delete', 'shop-1'),
  read(shop, 'ls-remote', '--heads', 'origin'),
  read(shop, 'rev-parse', '--verify', '--quiet', 'origin/shop-1'),
  // A worktree that is locked, and its end.
  call(shop, 'worktree', 'unlock', 'tree'),
  call(shop, 'worktree', 'lock', '--reason', 'an agent', 'tree'),
  call(shop, 'worktree', 'lock', 'tree'),
  call(shop, 'worktree', 'remove', 'tree'),
  call(shop, 'worktree', 'remove', '--force', 'tree'),
  call(shop, 'worktree', 'unlock', 'tree'),
  call(shop, 'worktree', 'remove', 'tree'),
]

/** The output with each commit's id as its number among those this git has named, since the two never give the same id. */
function numbered(output: string, named: string[]): string {
  return output.replace(/\b[0-9a-f]{40}\b/g, (id) => {
    if (!named.includes(id)) named.push(id)
    return `<commit ${String(named.indexOf(id))}>`
  })
}

test('the made-up git of the tests answers as the real one does', () => {
  const folder = mkdtempSync(join(tmpdir(), 'orchestra-git-'))
  try {
    // No setting of the machine reaches it: an empty file stands for the person's, the system's is not read, no variable
    // of git's is handed on, and git looks for the person's ignore file in this folder, which holds none.
    const none = join(folder, 'no-settings')
    writeFileSync(none, '')
    const kept = Object.entries(process.env).filter(([name]) => !name.toUpperCase().startsWith('GIT_'))
    const env: NodeJS.ProcessEnv = {
      ...Object.fromEntries(kept),
      GIT_CONFIG_GLOBAL: none,
      GIT_CONFIG_NOSYSTEM: '1',
      XDG_CONFIG_HOME: folder,
    }
    const root = join(folder, 'shop')
    const real = (at: string, args: readonly string[], input = '') => {
      const { status, stdout } = spawnSync('git', args, { cwd: join(root, at), env, encoding: 'utf8', input })
      return { exitCode: status, stdout }
    }
    const settings = [
      ['user.name', 'Ada'],
      ['user.email', 'ada@localhost'],
      ['core.autocrlf', 'false'],
    ] as const
    assert.equal(spawnSync('git', ['init', '-b', 'main', root], { env }).status, 0, 'git makes the scratch repository')
    const remote = join(folder, 'origin.git')
    assert.equal(spawnSync('git', ['init', '--bare', '-b', 'main', remote], { env }).status, 0, 'git makes the remote')
    for (const setting of settings) assert.equal(real(shop, ['config', ...setting]).exitCode, 0)

    const files = new Map<string, string>()
    const madeUp = makeGit(files)
    const folderOf = (at: string): string => (at === '' ? '/shop' : `/shop/${at}`)
    madeUp.run('/shop', ['init', '-b', 'main'])
    const named = { madeUp: [] as string[], real: [] as string[] }

    for (const [index, step] of steps.entries()) {
      const { at } = step
      const said = `step ${String(index + 1)}, ${JSON.stringify(step)}`
      if ('args' in step) {
        const ours = madeUp.run(folderOf(at), step.args, step.stdin)
        const theirs = real(at, step.args, step.stdin)
        assert.equal(ours.exitCode, theirs.exitCode, `${said}: the exit code`)
        const outputs = [numbered(ours.stdout, named.madeUp), numbered(theirs.stdout, named.real)]
        if (step.isRead) assert.equal(outputs[0], outputs[1], `${said}: the output`)
      } else {
        files.set(`${folderOf(at)}/${step.file}`, step.text)
        writeFileSync(join(root, at, step.file), step.text)
      }
      for (const place of madeUp.checkouts().map(({ path }) => path.slice('/shop/'.length))) {
        const status = ['status', '--porcelain']
        assert.equal(madeUp.run(folderOf(place), status).stdout, real(place, status).stdout, `${said}: the status`)
      }
    }
  } finally {
    rmSync(folder, { recursive: true, force: true })
  }
})
