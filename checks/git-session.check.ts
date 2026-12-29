// The made-up git beside the real one, in one long run: branches, a worktree, a merge, a commit by paths and a remote. And
// what the real one leaves of a work that is given up.

import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import { wayBack } from '../mod/text/end.ts'
import { call, feed, lose, read, settings, settingsIn, shop, type Step, testSteps, till, tree, wait, write } from './git-steps.ts'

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
  call(tree, 'add', '-A'),
  call(tree, 'commit', '-m', 'agent'),
  // The session's branch goes on beside the agent's, and takes its work in.
  write(shop, 'session.txt', 'session\n'),
  call(shop, 'add', 'session.txt'),
  call(shop, 'commit', '-m', 'session'),
  call(shop, 'merge', '--no-ff', '--no-edit', 'agent'),
  // A commit by a list of paths, without what is left out.
  write(shop, 'mine.txt', 'mine\n'),
  write(shop, 'my.key', 'key\n'),
  feed(shop, [':/', ':(exclude,top,literal)my.key', ':(exclude,top,literal)tree'], 'add', '-A'),
  read(shop, 'ls-files'),
  call(shop, 'commit', '-m', 'mine\n\nWith a body.'),
  write(shop, 'more.txt', 'more\n'),
  feed(shop, ['more.txt', ':(exclude,top,literal)my.key'], 'add', '-A'),
  feed(shop, ['none.txt'], 'add', '-A'),
  // What a program reads of the changes and of the commits.
  write(shop, 'till.txt', 'zero\none\nthree\nfour\n'),
  write(shop, 'mine.txt', 'a\0b\n'),
  read(shop, 'diff', '--numstat', 'HEAD'),
  read(shop, 'diff', '--numstat', '--no-renames', '-z', 'HEAD~2', 'HEAD'),
  read(shop, 'diff', '--name-only', 'HEAD~1', 'HEAD'),
  call(shop, 'diff', '--numstat', 'nowhere'),
  read(shop, 'log', '--format=%H %s', 'HEAD~2..HEAD'),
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
  call(shop, 'worktree', 'remove', '--force', 'tree'),
  // One whose folder is gone, locked and not.
  lose('tree'),
  read(shop, 'worktree', 'list', '--porcelain'),
  call(shop, 'worktree', 'add', '--force', 'tree', 'agent'),
  call(shop, 'worktree', 'unlock', 'tree'),
  read(shop, 'worktree', 'list', '--porcelain'),
  call(shop, 'worktree', 'add', 'tree', 'agent'),
  call(shop, 'worktree', 'add', '--force', 'tree', 'agent'),
  call(shop, 'worktree', 'add', '--force', 'tree', 'agent'),
  call(shop, 'worktree', 'add', 'second', 'agent'),
  call(shop, 'worktree', 'add', '--force', 'second', 'agent'),
  call(shop, 'worktree', 'remove', '--force', 'second'),
  lose('tree'),
  call(shop, 'worktree', 'remove', '--force', 'tree'),
  call(shop, 'worktree', 'add', 'tree', 'agent'),
  // Git's own folder, from the main checkout, from a folder in it and from a worktree.
  read(shop, 'rev-parse', '--git-path', 'info/exclude', '--git-common-dir', '--show-toplevel'),
  read(shop, 'rev-parse', '--path-format=absolute', '--git-path', 'info/exclude', '--git-common-dir'),
  read(shop, 'rev-parse', '--git-path', 'info/exclude', '--path-format=absolute', '--git-common-dir'),
  write(shop, 'src/till.ts', 'one\n'),
  read('src', 'rev-parse', '--git-path', 'info/exclude', '--git-common-dir', '--show-toplevel'),
  read(tree, 'rev-parse', '--git-path', 'info/exclude', '--git-common-dir', '--show-toplevel'),
  read(shop, 'rev-parse', '--verify', '--quiet', 'agent^{commit}'),
  read(shop, 'rev-parse', 'HEAD', 'agent'),
  call(shop, 'worktree', 'remove', '--force', 'tree'),
  call(shop, 'init', '-b', 'other'),
  read(shop, 'branch', '--show-current'),
  // A file under another name, and names that git writes in quotes without `-z`.
  call(shop, 'add', '-A'),
  call(shop, 'commit', '-m', 'all'),
  lose('mine.txt'),
  write(shop, 'other.txt', 'a\0b\n'),
  call(shop, 'add', '-A'),
  read(shop, 'status', '--porcelain', '--no-renames'),
  read(shop, 'diff', '--name-only', '--no-renames', 'HEAD'),
  call(shop, 'commit', '-m', 'renamed'),
  read(shop, 'diff', '--numstat', '--no-renames', '-z', 'HEAD~1', 'HEAD'),
  write(shop, 'a b.txt', 'a\n'),
  write(shop, 'ä.txt', 'a\n'),
  write(shop, "it's #1.txt", 'a\n'),
  read(shop, 'status', '--porcelain', '-z', '-uall'),
  call(shop, 'add', '-A'),
  // What is ignored: no tracked file, and a folder by its own rule only where it is one.
  write(shop, '.git/info/exclude', '*.txt\nmade/\n'),
  read(shop, 'check-ignore', '-q', 'new.txt'),
  call(shop, 'check-ignore', '-q', 'till.txt'),
  call(shop, 'check-ignore', '-q', 'made'),
  call(shop, 'check-ignore', '-q', 'made/'),
  call(shop, 'check-ignore', '-q', '.'),
  // The ignored files beside the changes: a folder by its own rule as one line, unless it holds something tracked.
  write(shop, 'made/deep/a.js', 'a\n'),
  write(shop, 'made/b.js', 'b\n'),
  write(shop, 'src/ä 1.txt', 'c\n'),
  write(shop, 'src/made/c.js', 'c\n'),
  call(shop, 'check-ignore', '-q', 'made'),
  call(shop, 'worktree', 'add', '-b', 'made', 'made/tree'),
  read(shop, 'status', '--porcelain', '-z', '-uall', '--no-renames', '--ignored=matching'),
  read(shop, 'status', '--porcelain', '-z', '-unormal', '--no-renames', '--ignored=matching'),
  call(shop, 'worktree', 'remove', '--force', 'made/tree'),
  write(shop, '.git/info/exclude', ''),
  call(shop, 'add', 'made/b.js'),
  write(shop, '.git/info/exclude', '*.txt\nmade/\n'),
  read(shop, 'status', '--porcelain', '-z', '-uall', '--no-renames', '--ignored=matching'),
  read(shop, 'status', '--porcelain', '-z', '-unormal', '--no-renames', '--ignored=matching'),
  // The time of a commit.
  wait(Date.UTC(2026, 5, 7, 22, 30)),
  call(shop, 'commit', '-m', 'later'),
  read(shop, 'log', '-1', '--format=%cI'),
  read(shop, 'for-each-ref', '--format=%(refname)', 'refs/heads/main'),
  read(shop, 'for-each-ref', '--format=%(refname)', 'refs/heads/mai'),
  // Every file as new again.
  call(shop, 'read-tree', '--empty'),
]

testSteps({ steps })

test('by the commands `end` names the folder of a work that is given up is as before, on a branch of its own and without one', () => {
  for (const hasBranch of [true, false]) {
    const folder = mkdtempSync(join(tmpdir(), 'orchestra-git-'))
    try {
      const env = settingsIn(folder)
      const root = join(folder, 'shop')
      const git = (...args: readonly string[]): string => {
        const { status, stdout, stderr } = spawnSync('git', args, { cwd: root, env, encoding: 'utf8' })
        assert.equal(status, 0, `git ${args.join(' ')}: ${stderr}`)
        return stdout
      }
      const put = (file: string, text: string): void => {
        writeFileSync(join(root, file), text)
      }
      const look = () => ({
        branch: git('branch', '--show-current'),
        status: git('status', '--porcelain', '-uall'),
        files: readdirSync(root, { recursive: true, withFileTypes: true })
          .filter((entry) => entry.isFile() && !join(entry.parentPath, entry.name).startsWith(join(root, '.git')))
          .map((entry) => [entry.name, readFileSync(join(entry.parentPath, entry.name), 'utf8')])
          .sort(),
      })
      mkdirSync(root)
      git('init', '-b', 'main')
      for (const setting of settings) git('config', ...setting)
      for (const file of ['till.txt', 'gone.txt', 'kept.txt']) put(file, till('two'))
      git('add', '-A')
      git('commit', '-m', 'first')
      // What the person has in no commit.
      put('kept.txt', till('mine'))
      put('mine.txt', 'mine\n')
      const before = look()
      const beganAt = git('rev-parse', 'HEAD').trim()

      if (hasBranch) git('switch', '--no-overwrite-ignore', '--no-track', '-c', 'shop-1', 'refs/heads/main')
      put('till.txt', till('built'))
      git('commit', '-m', 'one', '--', 'till.txt')
      rmSync(join(root, 'gone.txt'))
      mkdirSync(join(root, 'new'))
      put('new/part.txt', 'new\n')
      put('till.txt', till('built on'))
      git('add', '--', 'gone.txt', 'new/part.txt', 'till.txt')
      git('commit', '-m', 'two')
      assert.notDeepEqual(look(), before)

      const [, ...args] = (hasBranch ? wayBack.to('main') : wayBack.over(beganAt)).split(' ')
      git(...args)
      assert.deepEqual(look(), before)
    } finally {
      rmSync(folder, { recursive: true, force: true })
    }
  }
})
