// Holds the made-up git of the tests to the real one: the same steps in a scratch repository and in tests/git.ts end with
// the same exit code, but where git changed it between releases, and leave the same status and files, and what a program
// reads of an answer is the same. Git's wording is compared nowhere, since it changes with the release. A call at which the
// made-up one throws has no step here: its case is in tests/git.test.ts.

import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import {
  existsSync,
  lstatSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { test } from 'node:test'
import { type Hit, hitsInLog, knownInput, logArgs, logEnv, refForm, refsIn } from '../mod/core/push-log.ts'
import { pushSettings } from '../mod/core/pushed.ts'
import { findKeys } from '../mod/core/secrets.ts'
import { makeGit } from '../tests/git.ts'

/**
 * One step in the folder `at` below the repository's own: a file that is written there, a file or folder that is deleted
 * without git, the time from which on commits are made, a branch that the remote alone loses or has at this commit, a hook that refuses with this
 * text or no longer does, or a call of git with `stdin`, whose output is compared where it is made for a program to read. An
 * argument or a `stdin` with `<commit 1>` has the id there that `numbered` calls so.
 */
type Step = { readonly at: string } & (
  | { readonly file: string; readonly text: string }
  | { readonly deleted: string }
  | { readonly time: number }
  | { readonly dropped: string }
  | { readonly moved: string; readonly to: string }
  | { readonly hook: string; readonly says: string | null }
  | { readonly args: readonly string[]; readonly isRead?: true; readonly stdin?: string }
)

const shop = ''
const tree = 'tree'
const call = (at: string, ...args: readonly string[]): Step => ({ at, args })
const read = (at: string, ...args: readonly string[]): Step => ({ at, args, isRead: true })
const feed = (at: string, paths: readonly string[], ...args: readonly string[]): Step => ({
  at,
  args: [...args, '--pathspec-from-file=-', '--pathspec-file-nul'],
  stdin: paths.map((path) => `${path}\0`).join(''),
})
const write = (at: string, file: string, text: string): Step => ({ at, file, text })
const lose = (deleted: string): Step => ({ at: shop, deleted })
const refuse = (hook: string, says: string | null): Step => ({ at: shop, hook, says })
const wait = (time: number): Step => ({ at: shop, time })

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
  read(shop, 'log', '-z', '--grep=This reverts commit', '--format=%H%n%B', 'main..HEAD'),
  read(shop, 'log', '--grep=no such words', '--format=%H', 'main..HEAD'),
  // A commit by a list of paths, without what is left out.
  write(shop, 'mine.txt', 'mine\n'),
  write(shop, 'my.key', 'key\n'),
  read(shop, 'ls-files', '--others', '--exclude-standard'),
  feed(shop, [':/', ':(exclude,top,literal)my.key', ':(exclude,top,literal)tree'], 'add', '-A'),
  read(shop, 'ls-files'),
  call(shop, 'commit', '-m', 'mine\n\nWith a body.'),
  write(shop, 'more.txt', 'more\n'),
  feed(shop, ['more.txt', ':(exclude,top,literal)my.key'], 'add', '-A', '--ignore-errors'),
  feed(shop, ['none.txt'], 'add', '-A'),
  call(shop, 'read-tree', '--empty'),
  call(shop, 'reset'),
  // What a program reads of the changes and of the commits.
  write(shop, 'till.txt', 'zero\none\nthree\nfour\n'),
  write(shop, 'mine.txt', 'a\0b\n'),
  read(shop, 'ls-files', '--others', '--exclude-standard'),
  read(shop, 'ls-files', '--others', '--exclude-standard', '-z'),
  read(shop, 'diff', '--numstat', 'HEAD'),
  read(shop, 'diff', '--numstat', '--no-renames', '-z', 'HEAD~2', 'HEAD'),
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
  call(shop, 'worktree', 'remove', 'second'),
  lose('tree'),
  call(shop, 'worktree', 'remove', 'tree'),
  call(shop, 'worktree', 'add', 'tree', 'agent'),
  // Git's own folder, from the main checkout, from a folder in it and from a worktree.
  read(shop, 'rev-parse', '--git-path', 'info/exclude', '--git-common-dir', '--show-toplevel'),
  read(shop, 'rev-parse', '--path-format=absolute', '--git-path', 'info/exclude', '--git-common-dir'),
  read(shop, 'rev-parse', '--git-path', 'info/exclude', '--path-format=absolute', '--git-common-dir'),
  write(shop, 'src/till.ts', 'one\n'),
  read('src', 'rev-parse', '--git-path', 'info/exclude', '--git-common-dir', '--show-toplevel'),
  read(tree, 'rev-parse', '--git-path', 'info/exclude', '--git-common-dir', '--show-toplevel'),
  read(shop, 'rev-parse', '--verify', '--quiet', 'agent^{commit}'),
  read(shop, 'rev-parse', '--abbrev-ref', 'HEAD', 'agent'),
  call(shop, 'worktree', 'remove', 'tree'),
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
  read(shop, 'ls-files', '--others', '--exclude-standard'),
  write(shop, 'ä.txt', 'a\n'),
  write(shop, "it's #1.txt", 'a\n'),
  read(shop, 'ls-files', '--others', '--exclude-standard', '-z'),
  read(shop, 'status', '--porcelain', '-z', '-uall'),
  call(shop, 'add', '-A'),
  // What is ignored: no tracked file, and a folder by its own rule only where it is one.
  write(shop, '.git/info/exclude', '*.txt\nmade/\n'),
  read(shop, 'check-ignore', 'new.txt'),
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
  call(shop, 'worktree', 'remove', 'made/tree'),
  write(shop, '.git/info/exclude', ''),
  call(shop, 'add', 'made/b.js'),
  write(shop, '.git/info/exclude', '*.txt\nmade/\n'),
  read(shop, 'status', '--porcelain', '-z', '-uall', '--no-renames', '--ignored=matching'),
  read(shop, 'status', '--porcelain', '-z', '-unormal', '--no-renames', '--ignored=matching'),
  // The time of a commit.
  wait(Date.UTC(2026, 5, 7, 22, 30)),
  call(shop, 'commit', '-m', 'later'),
  read(shop, 'log', '-2', '--format=%cI %ct'),
  read(shop, 'for-each-ref', '--format=%(refname)', 'refs/heads/main'),
  read(shop, 'for-each-ref', '--format=%(refname)', 'refs/heads/mai'),
]

/** On `main` and on `side` the same line was changed, `side` holds `new.txt` besides, and `kept.txt` stands on both. */
const forked: readonly Step[] = [
  write(shop, 'till.txt', till('two')),
  write(shop, 'kept.txt', 'kept\n'),
  call(shop, 'add', '-A'),
  call(shop, 'commit', '-m', 'first'),
  call(shop, 'switch', '-c', 'side'),
  write(shop, 'till.txt', till('side')),
  write(shop, 'new.txt', 'new\n'),
  call(shop, 'add', '-A'),
  call(shop, 'commit', '-m', 'side'),
  call(shop, 'switch', 'main'),
]
const mergeSide = ['merge', '--no-ff', '--no-edit', 'side'] as const

/** What git writes over, and what it refuses over. */
const overwriting: readonly Step[] = [
  ...forked,
  // A new file of the person's in the way, also where it reads the same.
  write(shop, 'new.txt', 'mine\n'),
  call(shop, 'switch', 'side'),
  call(shop, ...mergeSide),
  call(shop, 'cherry-pick', 'side'),
  write(shop, 'new.txt', 'new\n'),
  call(shop, ...mergeSide),
  // An ignored one is written over without a word, but by a switch that is told not to.
  write(shop, 'new.txt', 'mine\n'),
  write(shop, '.git/info/exclude', 'new.txt\n'),
  call(shop, 'switch', '--no-overwrite-ignore', 'side'),
  call(shop, 'switch', '--no-overwrite-ignore', '-c', 'other', 'side'),
  call(shop, 'switch', '--no-overwrite-ignore', '--overwrite-ignore', 'side'),
  call(shop, 'switch', 'main'),
  write(shop, 'new.txt', 'mine\n'),
  call(shop, 'switch', 'side'),
  call(shop, 'switch', 'main'),
  write(shop, 'new.txt', 'mine\n'),
  call(shop, ...mergeSide),
  call(shop, 'revert', '--no-edit', '-m', '1', 'HEAD'),
  write(shop, 'new.txt', 'mine\n'),
  call(shop, 'revert', '--no-edit', 'HEAD'),
  write(shop, '.git/info/exclude', ''),
  call(shop, 'revert', '--no-edit', 'HEAD'),
  // A tracked file that was deleted is made anew, and is in the way once that is staged.
  lose('till.txt'),
  call(shop, 'switch', 'side'),
  lose('till.txt'),
  call(shop, 'add', '-A'),
  call(shop, 'switch', 'main'),
  call(shop, 'reset'),
  call(shop, 'checkout', '--', 'till.txt'),
  // A changed file in the way, a staged one in it and beside it.
  write(shop, 'till.txt', till('mine')),
  call(shop, 'switch', 'main'),
  call(shop, 'add', 'till.txt'),
  call(shop, 'switch', 'main'),
  call(shop, 'cherry-pick', 'main'),
  call(shop, 'restore', '--source=HEAD', '--staged', '--worktree', 'till.txt'),
  call(shop, 'switch', 'main'),
  write(shop, 'kept.txt', 'staged\n'),
  call(shop, 'add', 'kept.txt'),
  call(shop, 'revert', '--no-edit', 'HEAD'),
  call(shop, 'switch', 'side'),
]

/** What is left open, what a second one says beside it, and the commits that are refused. */
const opening: readonly Step[] = [
  ...forked,
  write(shop, 'till.txt', till('main')),
  call(shop, 'commit', '-am', 'main'),
  write(shop, 'kept.txt', 'carried\n'),
  // A merge with a conflict, unsolved and solved.
  read(shop, 'rev-parse', '--verify', '--quiet', 'MERGE_HEAD'),
  call(shop, ...mergeSide),
  read(shop, 'rev-parse', '--verify', '--quiet', 'MERGE_HEAD'),
  read(shop, 'rev-parse', '--verify', '--quiet', 'REVERT_HEAD'),
  call(shop, ...mergeSide),
  call(shop, 'revert', '--no-edit', 'HEAD'),
  call(shop, 'cherry-pick', 'HEAD'),
  call(shop, 'revert', '--abort'),
  call(shop, 'cherry-pick', '--abort'),
  call(shop, 'switch', 'side'),
  call(shop, 'switch', '-c', 'other'),
  call(shop, 'commit', '-m', 'no'),
  call(shop, 'checkout', '--', 'till.txt'),
  call(shop, 'checkout', 'HEAD', '--', 'till.txt'),
  call(shop, ...mergeSide),
  call(shop, 'revert', '--no-edit', 'HEAD'),
  call(shop, 'cherry-pick', 'HEAD'),
  // A file of the merge that is in no conflict and was changed since keeps all of it open.
  write(shop, 'new.txt', 'changed\n'),
  call(shop, 'merge', '--abort'),
  call(shop, 'revert', '--abort'),
  call(shop, 'reset', '--merge'),
  call(shop, '--literal-pathspecs', 'checkout', '--', 'new.txt'),
  call(shop, 'merge', '--abort'),
  call(shop, 'merge', '--abort'),
  // A revert with one, which the end of a cherry-pick takes back too.
  write(shop, 'till.txt', till('later')),
  call(shop, 'commit', '-m', 'later', '--allow-empty'),
  call(shop, 'add', 'till.txt'),
  call(shop, 'commit', '-m', 'last'),
  call(shop, 'revert', '--no-edit', 'HEAD~2'),
  read(shop, 'rev-parse', '--verify', '--quiet', 'REVERT_HEAD'),
  call(shop, ...mergeSide),
  call(shop, 'merge', '--abort'),
  call(shop, 'switch', 'side'),
  call(shop, 'cherry-pick', '--abort'),
  call(shop, 'revert', '--no-edit', 'HEAD~2'),
  write(shop, 'till.txt', till('both')),
  call(shop, 'add', 'till.txt'),
  call(shop, 'revert', '--no-edit', 'HEAD'),
  call(shop, 'cherry-pick', 'side'),
  call(shop, 'switch', 'side'),
  call(shop, 'revert', '--abort'),
  // A cherry-pick with one, whose solution a revert's end throws away.
  call(shop, 'cherry-pick', 'side'),
  read(shop, 'rev-parse', '--verify', '--quiet', 'CHERRY_PICK_HEAD'),
  call(shop, ...mergeSide),
  write(shop, 'till.txt', till('both')),
  call(shop, 'add', 'till.txt'),
  call(shop, ...mergeSide),
  call(shop, 'revert', '--no-edit', 'HEAD'),
  call(shop, 'switch', 'side'),
  call(shop, 'revert', '--abort'),
  call(shop, 'cherry-pick', 'side'),
  write(shop, 'till.txt', till('both')),
  call(shop, 'add', 'till.txt'),
  call(shop, 'commit', '--no-edit'),
  read(shop, 'log', '-1', '--format=%s %P'),
  // One that brings nothing stays open.
  call(shop, 'cherry-pick', 'HEAD'),
  call(shop, 'cherry-pick', '--abort'),
  // The message of another commit.
  call(shop, 'commit', '-C', 'side', '--allow-empty'),
  read(shop, 'log', '-1', '--format=%B'),
  call(shop, 'commit', '-C', 'nowhere', '--allow-empty'),
  // A hook refuses a commit, a merge and a revert, each with what it leaves.
  refuse('pre-commit', 'not clean'),
  call(shop, 'commit', '-am', 'no'),
  call(shop, 'reset'),
  call(shop, 'commit', '-m', 'no', '--allow-empty'),
  refuse('pre-commit', null),
  call(shop, 'switch', '-c', 'third', 'main~1'),
  call(shop, 'switch', 'main~1', '--detach'),
  refuse('commit-msg', 'no number'),
  write(shop, 'more.txt', 'more\n'),
  call(shop, 'add', 'more.txt'),
  call(shop, 'commit', '-m', 'no'),
  call(shop, 'commit', '--no-verify', '-m', 'more'),
  refuse('commit-msg', null),
  ...['pre-merge-commit', 'prepare-commit-msg', 'commit-msg'].flatMap((hook) => [
    refuse(hook, 'the tests fail'),
    call(shop, 'merge', '--no-ff', '--no-edit', 'main'),
    read(shop, 'rev-parse', '--verify', '--quiet', 'MERGE_HEAD'),
    call(shop, 'merge', '--no-ff', '--no-edit', 'main'),
    call(shop, 'merge', '--abort'),
    refuse(hook, null),
  ]),
  refuse('pre-commit', 'only for a commit'),
  call(shop, 'merge', '--no-ff', '--no-edit', 'main'),
  refuse('pre-commit', null),
  refuse('commit-msg', 'not asked by a revert'),
  call(shop, 'revert', '--no-edit', '-m', '1', 'HEAD'),
  call(shop, 'revert', '--no-edit', 'HEAD'),
  refuse('commit-msg', null),
  refuse('prepare-commit-msg', 'no'),
  call(shop, 'commit', '--no-verify', '--allow-empty', '-m', 'no'),
  call(shop, 'revert', '--no-edit', '-m', '1', 'HEAD~2'),
  read(shop, 'rev-parse', '--verify', '--quiet', 'REVERT_HEAD'),
  call(shop, 'revert', '--abort'),
  feed(shop, ['till.txt', 'other.txt'], 'restore', '--source=HEAD', '--staged', '--worktree'),
  feed(shop, ['till.txt'], 'restore', '--source=HEAD', '--staged', '--worktree'),
  call(shop, 'cherry-pick', 'side'),
  call(shop, 'cherry-pick', '--abort'),
  refuse('prepare-commit-msg', null),
  // No key signs.
  call(shop, 'config', 'gpg.program', 'no-such-program'),
  call(shop, 'config', 'commit.gpgsign', 'true'),
  call(shop, 'commit', '-am', 'no'),
  call(shop, 'switch', '--detach', 'main~2'),
  call(shop, 'merge', '--no-ff', '--no-edit', 'side'),
  read(shop, 'rev-parse', '--verify', '--quiet', 'MERGE_HEAD'),
  call(shop, 'merge', '--abort'),
  call(shop, 'revert', '--no-edit', 'HEAD'),
  call(shop, 'config', 'commit.gpgsign', 'false'),
]

/** What a kill leaves: the lock of the index, for the main checkout and for a worktree. */
const locking: readonly Step[] = [
  ...forked,
  call(shop, 'worktree', 'add', '-b', 'agent', 'tree'),
  refuse('pre-merge-commit', 'no'),
  call(shop, ...mergeSide),
  refuse('pre-merge-commit', null),
  write(shop, '.git/index.lock', ''),
  call(shop, 'merge', '--abort'),
  lose('.git/index.lock'),
  call(shop, 'merge', '--abort'),
  write(shop, '.git/index.lock', ''),
  write(shop, 'kept.txt', 'carried\n'),
  call(shop, 'add', '-A'),
  call(shop, 'commit', '-am', 'no'),
  call(shop, 'reset'),
  call(shop, 'read-tree', '--empty'),
  call(shop, 'checkout', '--', 'kept.txt'),
  call(shop, 'restore', '--source=HEAD', '--staged', '--worktree', '--', 'kept.txt'),
  call(shop, ...mergeSide),
  call(shop, 'merge', '--no-ff', '--no-edit', 'main'),
  call(shop, 'revert', '--no-edit', 'HEAD'),
  call(shop, 'cherry-pick', 'side'),
  call(shop, 'switch', 'side'),
  call(shop, 'switch', '-c', 'other', 'side'),
  call(shop, 'switch', '-c', 'other'),
  call(tree, ...mergeSide),
  write(shop, '.git/worktrees/tree/index.lock', ''),
  call(tree, 'reset'),
]

const writing = ['diff', '--binary', '--no-ext-diff', '--no-textconv'] as const

/** The status of one path alone. */
const one = (path: string): Step => read(shop, 'status', '--porcelain', '-z', '-uall', '--no-renames', '--', path)

/** How paths are read. */
const naming: readonly Step[] = [
  ...['app/[id].txt', 'app/i.txt', 'app/deep/a.txt', 'b.txt', 'c.txt', '-d.txt', 'same.txt'].map((file) =>
    write(shop, file, 'old\n'),
  ),
  call(shop, 'add', '-A'),
  call(shop, 'commit', '-m', 'first'),
  ...['app/[id].txt', 'app/i.txt', 'app/deep/a.txt', 'b.txt', '-d.txt'].map((file) => write(shop, file, 'newer\n')),
  lose('c.txt'),
  write(shop, 'new.txt', 'new\n'),
  // What differs from the index, written into a file, over an earlier one too.
  ...[['app/[id].txt', 'b.txt', 'c.txt', 'new.txt', 'same.txt'], ['app'], ['nowhere.txt']].map((paths) =>
    call(shop, '--literal-pathspecs', ...writing, '--output=/shop/.git/kept.patch', '--', ...paths),
  ),
  call(shop, '--literal-pathspecs', ...writing, '--output=/shop/.git/nowhere/kept.patch', '--', 'b.txt'),
  // One path alone: unknown to git, and then beside a staged one, refused by a hook, taken, and with nothing new.
  write(shop, 'one.txt', 'one\n'),
  write(shop, 'staged.txt', 'staged\n'),
  call(shop, 'commit', '-m', 'one', '--', 'one.txt'),
  ...['one.txt', 'nowhere.txt'].map(one),
  call(shop, 'add', '--', 'one.txt', 'staged.txt'),
  write(shop, 'one.txt', 'newer\n'),
  one('one.txt'),
  refuse('pre-commit', 'not clean'),
  call(shop, 'commit', '-m', 'one', '--', 'one.txt'),
  refuse('pre-commit', null),
  call(shop, 'commit', '-m', 'one', '--', 'one.txt'),
  call(shop, 'commit', '-m', 'one', '--', 'one.txt'),
  call(shop, 'reset'),
  lose('staged.txt'),
  // Names taken literally, behind "--" and from standard input.
  call(shop, '--literal-pathspecs', 'checkout', '--', 'app/[id].txt'),
  write(shop, 'app/[id].txt', 'newer\n'),
  feed(shop, ['app/[id].txt', '-d.txt'], '--literal-pathspecs', 'add', '-A'),
  feed(shop, ['app/[id].txt'], '--literal-pathspecs', 'checkout'),
  feed(shop, ['app/[id].txt'], '--literal-pathspecs', 'checkout', 'HEAD'),
  call(shop, 'checkout', 'HEAD', '--', '-d.txt'),
  // A folder, a path in the folder a call runs in, and one that is not there beside one that is.
  call('app', 'checkout', '--', 'deep'),
  call('app', 'checkout', '--', 'b.txt'),
  call(shop, 'checkout', '--', 'b.txt', 'nowhere.txt'),
  call('app', 'add', 'i.txt'),
  // What is staged comes back from the commit alone: a changed, a deleted and a new file.
  call(shop, 'add', '-A'),
  call(shop, 'checkout', '--', 'app/i.txt'),
  call(shop, 'checkout', '--', 'c.txt'),
  call(shop, 'checkout', 'HEAD', '--', 'app/i.txt', 'c.txt'),
  call(shop, 'checkout', 'HEAD', '--', 'new.txt'),
  call(shop, 'restore', '--source=HEAD', '--staged', '--worktree', '--', 'new.txt', 'app', 'b.txt'),
  call(shop, 'restore', '--source=HEAD', '--staged', '--worktree', '--', 'new.txt'),
  // An ignored file that is named is left out, and the others are added.
  write(shop, '.git/info/exclude', 'mine.txt\nmade/\n'),
  write(shop, 'mine.txt', 'mine\n'),
  write(shop, 'made/a.js', 'made\n'),
  write(shop, 'new.txt', 'new\n'),
  call(shop, 'add', 'mine.txt', 'new.txt'),
  call(shop, 'add', 'made'),
  call(shop, 'add', '.'),
]

/** How a program tells a landing that a kill left staged, and what a merge would bring. */
const comparing: readonly Step[] = [
  ...forked,
  read(shop, 'diff', '--raw', '-z', '--no-renames', '--no-abbrev', 'main', 'side'),
  read(shop, 'diff', '--raw', '-z', '--no-renames', '--no-abbrev', 'side', 'main'),
  { at: shop, args: ['hash-object', '--stdin-paths'], isRead: true, stdin: 'till.txt\nkept.txt\n' },
  { at: shop, args: ['hash-object', '--stdin-paths'], stdin: 'till.txt\nnowhere.txt\n' },
  read(shop, 'write-tree'),
  read(shop, 'merge-tree', '--write-tree', 'main', 'side'),
  read(shop, 'log', '-1', '--format=%T', 'main'),
  // What it holds already.
  read(shop, 'merge-tree', '--write-tree', 'main', 'main~1'),
  // From another commit than the last one both hold.
  read(shop, 'merge-tree', '--write-tree', '--merge-base=main', 'main', 'side'),
  call(shop, 'merge-tree', '--write-tree', 'main', 'nowhere'),
  write(shop, 'kept.txt', 'carried\n'),
  refuse('pre-merge-commit', 'no'),
  call(shop, ...mergeSide),
  read(shop, 'write-tree'),
  { at: shop, args: ['hash-object', '--stdin-paths'], isRead: true, stdin: 'till.txt\nnew.txt\n' },
  call(shop, 'reset', '--merge'),
  read(shop, 'rev-parse', '--verify', '--quiet', 'MERGE_HEAD'),
  refuse('pre-merge-commit', null),
  // A staged change on which another follows keeps all of it from going.
  write(shop, 'more.txt', 'more\n'),
  write(shop, 'till.txt', till('staged')),
  call(shop, 'add', 'till.txt', 'more.txt'),
  write(shop, 'till.txt', till('changed')),
  call(shop, 'reset', '--merge'),
  call(shop, 'add', 'till.txt'),
  call(shop, 'reset', '--merge'),
  // The same with a conflict.
  write(shop, 'till.txt', till('main')),
  call(shop, 'commit', '-am', 'main'),
  call(shop, 'merge-tree', '--write-tree', 'main', 'side'),
  write(shop, 'kept.txt', 'carried\n'),
  call(shop, ...mergeSide),
  call(shop, 'write-tree'),
  call(shop, 'reset', '--merge'),
  // A merge that is finished, taken back beside a change that is not staged and a new file.
  write(shop, 'kept.txt', 'carried\n'),
  write(shop, 'beside.txt', 'beside\n'),
  call(shop, 'merge', '--no-ff', '--no-edit', 'side~1'),
  call(shop, 'switch', '-c', 'taken', 'side~1'),
  write(shop, 'taken.txt', 'taken\n'),
  call(shop, 'add', 'taken.txt'),
  call(shop, 'commit', '-m', 'taken'),
  call(shop, 'switch', 'main'),
  call(shop, 'merge', '--no-ff', '--no-edit', 'taken'),
  call(shop, 'reset', '--merge', 'nowhere'),
  call(shop, 'reset', '--merge', 'HEAD^1'),
  read(shop, 'log', '-1', '--format=%s'),
  call(shop, 'merge', '--no-ff', '--no-edit', 'taken'),
  write(shop, 'taken.txt', 'changed\n'),
  call(shop, 'reset', '--merge', 'HEAD^1'),
  lose('taken.txt'),
  call(shop, 'reset', '--merge', 'HEAD^1'),
  write(shop, 'taken.txt', 'mine\n'),
  call(shop, 'reset', '--merge', 'taken'),
  lose('taken.txt'),
  lose('beside.txt'),
  call(shop, 'checkout', '--', 'kept.txt'),
  // The commit two branches were parted at, once one of them was merged into the other.
  call(shop, 'switch', '-c', 'agent', 'side'),
  call(shop, 'commit', '--allow-empty', '-m', 'agent'),
  read(shop, 'merge-base', 'agent', 'side'),
  read(shop, 'merge-base', 'main', 'agent'),
  call(shop, 'switch', '-c', 'both', 'side~1'),
  call(shop, 'merge', '--no-ff', '--no-edit', 'side'),
  read(shop, 'merge-base', 'both', 'agent'),
  read(shop, 'merge-base', 'both', 'main'),
]

/** A landing: its commit is made in the worktree on no branch, and the checkout follows to it beside what is changed there. */
const following: readonly Step[] = [
  ...forked,
  call(shop, 'worktree', 'add', 'tree', 'side'),
  call(tree, 'switch', '--detach', 'main'),
  call(tree, 'merge', '--no-ff', '--no-edit', '-m', "Merge branch 'side' into main", 'side'),
  read(tree, 'log', '-1', '--format=%P %s'),
  call(tree, 'switch', '-c', 'made'),
  call(tree, 'checkout', '--force', 'side', '--'),
  // What stands in the way: a changed file, a staged one, a new one and an ignored one.
  write(shop, 'till.txt', till('mine')),
  call(shop, 'merge', '--ff-only', '--no-overwrite-ignore', 'made'),
  call(shop, 'add', 'till.txt'),
  call(shop, 'merge', '--ff-only', '--no-overwrite-ignore', 'made'),
  call(shop, 'checkout', 'HEAD', '--', 'till.txt'),
  write(shop, 'new.txt', 'mine\n'),
  call(shop, 'merge', '--ff-only', '--no-overwrite-ignore', 'made'),
  write(shop, '.git/info/exclude', 'new.txt\n'),
  call(shop, 'merge', '--ff-only', '--no-overwrite-ignore', 'made'),
  lose('new.txt'),
  write(shop, '.git/index.lock', ''),
  call(shop, 'merge', '--ff-only', 'made'),
  lose('.git/index.lock'),
  // Beside a file that is staged and changed again it goes, and beside another commit it does not.
  write(shop, 'kept.txt', 'staged\n'),
  call(shop, 'add', 'kept.txt'),
  write(shop, 'kept.txt', 'changed\n'),
  call(shop, 'merge', '--ff-only', '--no-overwrite-ignore', 'made'),
  read(shop, 'log', '-1', '--format=%P %s'),
  call(shop, 'merge', '--ff-only', 'made'),
  call(tree, 'commit', '--allow-empty', '-m', 'apart'),
  call(shop, 'merge', '--ff-only', 'side'),
  // By force a branch comes back over an open merge, a changed file and a new one in the way.
  call(tree, 'switch', '--detach', 'made~1'),
  refuse('commit-msg', 'no'),
  call(tree, 'merge', '--no-ff', '--no-edit', 'side'),
  write(tree, 'till.txt', till('a hook')),
  write(tree, 'beside.txt', 'beside\n'),
  call(tree, 'checkout', '--force', 'side', '--'),
  read(tree, 'branch', '--show-current'),
  read(tree, 'rev-parse', '--verify', '--quiet', 'MERGE_HEAD'),
]

const place = '.claude/worktrees/agent'
const kept = '--output=/shop/.git/kept.patch'

/** What a reader is given: a checkout of one commit, the change up to it in a file, and whether two commits hold the same. */
const freezing: readonly Step[] = [
  ...forked,
  ...['main^{tree}', 'side^{tree}'].map((name) => read(shop, 'rev-parse', '--verify', name)),
  read(shop, 'rev-parse', '--verify', '--quiet', 'nowhere^{tree}'),
  call(shop, 'diff', '--no-ext-diff', '--no-textconv', kept, 'main', 'side'),
  call(shop, 'diff', kept, 'side', 'main'),
  call(shop, '--literal-pathspecs', 'diff', kept, 'main', 'side', '--', 'new.txt', 'kept.txt'),
  read(shop, '--literal-pathspecs', 'diff', '--numstat', '-z', 'main', 'side', '--', 'till.txt'),
  read(shop, '--literal-pathspecs', 'diff', '--name-only', '--no-renames', 'main', 'side', '--', 'new.txt', 'kept.txt'),
  // From a tree that is no commit's: the empty one, which every git knows.
  read(shop, 'diff', '--name-only', '--no-renames', '4b825dc642cb6eb9a060e54bf8d69288fbee4904', 'main'),
  call(shop, 'diff', kept, 'main', 'main'),
  call(shop, 'diff', kept, '4b825dc642cb6eb9a060e54bf8d69288fbee4904', 'side'),
  // The tree of "side" by its own id, the second that a call above named.
  call(shop, 'diff', kept, '<commit 1>', 'main'),
  call(shop, 'diff', kept, 'main', 'nowhere'),
  call(shop, 'diff', '--output=/shop/.git/nowhere/kept.patch', 'main', 'side'),
  // What each of several commits changed, that of a merge as it came to the branch.
  ...[
    ['main', 'side'],
    ['made', 'side'],
  ].flatMap((commits, index) => [
    ...(index === 0 ? [] : [call(shop, 'switch', '-c', 'made'), call(shop, ...mergeSide), call(shop, 'switch', 'main')]),
    call(shop, 'log', '--no-walk=unsorted', '-p', '--format=commit %H', '--diff-merges=first-parent', kept, ...commits),
  ]),
  // Two of one name, which git tells apart in its own folder.
  call(shop, 'worktree', 'add', '--detach', 'one/tree', 'side'),
  call(shop, 'worktree', 'add', '--detach', 'two/tree', 'main'),
  call(shop, 'worktree', 'add', '--detach', 'two/tree', 'main'),
  call(shop, 'worktree', 'add', '--detach', 'three/tree', 'nowhere'),
  read(shop, 'worktree', 'list', '--porcelain'),
  read('two/tree', 'rev-parse', '--git-path', 'index.lock'),
  // To another commit, with and without what stands in the way there.
  call('two/tree', 'checkout', '--detach', 'side'),
  read('two/tree', 'rev-parse', '--abbrev-ref', 'HEAD'),
  call('two/tree', 'checkout', '--detach', 'side~1'),
  write('two/tree', 'new.txt', 'mine\n'),
  write('two/tree', 'till.txt', till('mine')),
  call('two/tree', 'checkout', '--detach', 'side'),
  call('two/tree', 'checkout', '--detach', '1234567890'.repeat(4)),
  call('two/tree', 'checkout', '--force', '--detach', '1234567890'.repeat(4)),
  call('two/tree', 'checkout', '--force', '--detach', 'side'),
  read('two/tree', 'log', '-1', '--format=%H'),
  // By force it goes with what is changed in it, and then comes anew.
  write('two/tree', 'mine.txt', 'mine\n'),
  call(shop, 'worktree', 'remove', 'two/tree'),
  call(shop, 'worktree', 'remove', '--force', 'two/tree'),
  call(shop, 'worktree', 'add', '--force', '--force', '--detach', 'two/tree', 'main'),
  // A branch without the commits that a place has, one of which is not here.
  ...['side', 'main', 'nowhere'].map((name) => ({
    at: shop,
    args: ['rev-list', '--ignore-missing', '--stdin', name],
    stdin: `^<commit 1>\n^${'1234567890'.repeat(4)}\n`,
    isRead: true as const,
  })),
  read(shop, 'for-each-ref', refForm, 'refs/heads', 'refs/tags'),
]

/** Several commits taken back together, whose one commit follows apart, and what a conflict on the way leaves. */
const undoing: readonly Step[] = [
  ...['one\ntwo\nthree\n', 'ONE\ntwo\nthree\n', 'ONE\ntwo\nTHREE\n'].flatMap((text, index) => [
    write(shop, 'till.txt', text),
    ...(index === 2 ? [write(shop, 'new.txt', 'new\n')] : []),
    call(shop, 'add', '-A'),
    call(shop, 'commit', '-m', `till ${String(index)}`),
  ]),
  call(shop, 'revert', '--no-commit', 'HEAD', 'HEAD~1'),
  read(shop, 'rev-parse', '--verify', '--quiet', 'REVERT_HEAD'),
  refuse('pre-commit', 'not asked'),
  call(shop, 'commit', '--no-verify', '-m', 'both\n\nWith a body.'),
  read(shop, 'log', '-1', '--format=%B'),
  read(shop, 'rev-parse', '--verify', '--quiet', 'REVERT_HEAD'),
  // One of them took another one back, and goes with it.
  call(shop, 'revert', '--no-commit', 'HEAD', 'HEAD~1'),
  call(shop, 'commit', '--no-verify', '--allow-empty', '-m', 'none'),
  write(shop, 'till.txt', 'uno\ntwo\nthree\n'),
  call(shop, 'add', '-A'),
  refuse('pre-commit', null),
  call(shop, 'commit', '-m', 'later'),
  call(shop, 'revert', '--no-commit', 'HEAD~3', 'HEAD~4'),
]

/** A worktree that is locked, lost its `.git`, was deleted, or lacks a file. */
const losing: readonly Step[] = [
  ...forked,
  write(shop, '.git/info/exclude', '.claude/worktrees/\n'),
  call(shop, 'worktree', 'add', '-b', 'agent', place),
  // The folder that git ignores in the checkout around it is a checkout of its own.
  call(place, 'check-ignore', '-q', '.'),
  call(shop, 'check-ignore', '-q', place),
  read(place, 'rev-parse', '--git-path', 'info/exclude'),
  // A file that is missing is a change.
  lose(`${place}/kept.txt`),
  call(shop, 'worktree', 'remove', place),
  // Without its ".git" git answers for the checkout around it, and neither takes it away nor makes it anew.
  write(shop, 'kept.txt', 'carried\n'),
  lose(`${place}/.git`),
  read(shop, 'worktree', 'list', '--porcelain'),
  read(place, 'rev-parse', '--show-toplevel'),
  read(place, 'branch', '--show-current'),
  read(place, 'status', '--porcelain', '-z', '-uall'),
  call(place, 'checkout', '--', 'kept.txt'),
  call(place, 'add', 'till.txt'),
  call(place, 'add', '-A'),
  call(place, 'commit', '-m', 'not the agent'),
  call(shop, 'worktree', 'remove', place),
  call(shop, 'worktree', 'remove', '--force', place),
  call(shop, 'worktree', 'add', '--force', place, 'agent'),
  call(shop, 'worktree', 'lock', place),
  call(shop, 'worktree', 'unlock', place),
  call(shop, 'branch', '-D', 'agent'),
  // Deleted, with the lock of an agent that was killed.
  call(shop, 'worktree', 'lock', '--reason', 'an agent', place),
  lose(place),
  call(shop, 'worktree', 'remove', place),
  call(shop, 'worktree', 'add', '--force', place, 'agent'),
  call(shop, 'worktree', 'unlock', place),
  call(shop, 'worktree', 'add', '--force', place, 'agent'),
  read(place, 'log', '-1', '--format=%s'),
  // On another branch than its own, and on none.
  call(place, 'switch', '-c', 'feature'),
  write(place, 'made.txt', 'made\n'),
  call(place, 'add', '-A'),
  call(place, 'commit', '-m', 'made'),
  read(shop, 'for-each-ref', '--format=%(refname)', '--contains', 'feature', 'refs/heads'),
  call(place, 'switch', '--detach', 'feature'),
  call(place, 'commit', '--allow-empty', '-m', 'alone'),
  { at: place, args: ['for-each-ref', '--format=%(refname)', '--contains', 'HEAD'], isRead: true },
  { at: place, args: ['for-each-ref', '--format=%(refname)', '--contains', 'HEAD~1'], isRead: true },
  call(shop, 'for-each-ref', '--format=%(refname)', '--contains', 'nowhere'),
  call(shop, 'worktree', 'remove', place),
]

/** Branches of a remote, the order and the choice of commits, and files under another name. */
const reading: readonly Step[] = [
  ...forked,
  call(shop, 'remote', 'add', 'origin', '../origin.git'),
  call(shop, 'push', 'origin', 'main'),
  read(shop, 'for-each-ref', '--format=%(push:remotename)', 'refs/heads/side'),
  call(shop, 'push', '-u', 'origin', 'side'),
  read(shop, 'for-each-ref', '--format=%(push:remotename)', 'refs/heads/side'),
  read(shop, 'for-each-ref', '--format=%(push:remotename)', 'refs/heads/nowhere'),
  call(shop, 'config', 'remote.pushDefault', 'hub'),
  read(shop, 'for-each-ref', '--format=%(push:remotename)', 'refs/heads/side'),
  call(shop, 'switch', '-c', 'feature/side', 'side'),
  wait(Date.UTC(2026, 5, 7, 22, 30)),
  call(shop, 'commit', '--allow-empty', '-m', 'feature'),
  call(shop, 'push', 'origin', 'feature/side'),
  read(shop, 'ls-remote', '--heads', 'origin'),
  read(shop, 'ls-remote', '--heads', 'origin', 'side'),
  read(shop, 'ls-remote', '--heads', 'origin', 'refs/heads/side'),
  // What a push asks: the settings that say what goes, where it goes, and what is there.
  call(shop, 'config', '--get-regexp', '^push\\.'),
  call(shop, 'config', 'push.followTags', 'true'),
  read(shop, 'config', '--get-regexp', pushSettings),
  call(shop, 'config', '--global', 'push.default', 'simple'),
  read(shop, '-c', 'push.default=matching', '-c', 'remote.Hub.Mirror=yes', 'config', '--show-scope', '--get-regexp', pushSettings),
  read(shop, 'remote', 'get-url', '--push', '--all', 'origin'),
  call(shop, 'config', 'remote.origin.pushurl', '../fork.git'),
  read(shop, 'remote', 'get-url', '--push', '--all', 'origin'),
  call(shop, 'config', 'remote.origin.pushurl', '../origin.git'),
  call(shop, 'remote', 'get-url', '--push', '--all', '../origin.git'),
  read(shop, 'ls-remote', '--heads', '--tags', '../origin.git'),
  call(shop, 'ls-remote', '--heads', '--tags', '../nowhere.git'),
  // The remote's own branch, once the one it points to is gone.
  call(shop, 'remote', 'set-head', 'origin', 'side'),
  read(shop, 'for-each-ref', '--format=%(refname)', 'refs/remotes'),
  call(shop, 'push', 'origin', '--delete', 'side'),
  read(shop, 'symbolic-ref', '--quiet', 'refs/remotes/origin/HEAD'),
  read(shop, 'rev-parse', '--verify', '--quiet', 'refs/remotes/origin/HEAD^{commit}'),
  read(shop, 'for-each-ref', '--format=%(refname)', 'refs/remotes'),
  // A branch that the remote alone lost, and one deleted here only where it stands at a commit.
  { at: shop, dropped: 'feature/side' },
  read(shop, 'ls-remote', '--heads', 'origin'),
  read(shop, 'for-each-ref', '--format=%(refname)', 'refs/remotes'),
  call(shop, 'push', 'origin', '--delete', 'feature/side'),
  read(shop, 'for-each-ref', '--format=%(refname)', 'refs/remotes'),
  call(shop, 'switch', '-c', 'moved', 'side'),
  call(shop, 'switch', 'main'),
  call(shop, 'update-ref', '-d', 'refs/heads/moved', 'main'),
  call(shop, 'update-ref', '-d', 'refs/heads/moved', 'nowhere'),
  call(shop, 'update-ref', '-d', 'refs/heads/none', 'main'),
  read(shop, 'for-each-ref', '--format=%(refname)', 'refs/heads'),
  call(shop, 'update-ref', '-d', 'refs/heads/moved', 'side'),
  call(shop, 'update-ref', '-d', 'refs/heads/moved', 'side'),
  call(shop, 'update-ref', '-d', 'refs/remotes/origin/feature/side', 'feature/side'),
  read(shop, 'for-each-ref', '--format=%(refname)'),
  // A branch fetched from the remote, and one moved here by a fast-forward alone.
  call(shop, 'update-ref', '-d', 'refs/remotes/origin/main', 'main'),
  call(shop, 'fetch', '--no-tags', 'origin', '+refs/heads/main:refs/remotes/origin/main'),
  read(shop, 'rev-parse', '--verify', '--quiet', 'refs/remotes/origin/main'),
  call(shop, 'fetch', '--no-tags', 'origin', '+refs/heads/none:refs/remotes/origin/none'),
  call(shop, 'fetch', '--no-tags', 'hub', '+refs/heads/main:refs/remotes/hub/main'),
  call(shop, 'fetch', '.', 'refs/remotes/origin/main:refs/heads/main'),
  call(shop, 'switch', '-c', 'lagging', 'main'),
  call(shop, 'switch', '-c', 'ahead', 'main'),
  call(shop, 'commit', '--allow-empty', '-m', 'ahead'),
  call(shop, 'push', 'origin', 'ahead'),
  call(shop, 'fetch', '.', 'refs/remotes/origin/ahead:refs/heads/lagging'),
  read(shop, 'rev-parse', '--verify', '--quiet', 'refs/heads/lagging'),
  call(shop, 'fetch', '.', 'refs/remotes/origin/main:refs/heads/lagging'),
  read(shop, 'rev-parse', '--verify', '--quiet', 'refs/heads/lagging'),
  call(shop, 'fetch', '.', 'refs/remotes/origin/none:refs/heads/lagging'),
  call(shop, 'switch', 'main'),
  call(shop, 'branch', '-D', 'lagging'),
  call(shop, 'branch', '-D', 'ahead'),
  call(shop, 'push', 'origin', '--delete', 'ahead'),
  // What a new branch follows.
  call(shop, 'switch', '-c', 'own', 'origin/main'),
  read(shop, 'config', '--get', 'branch.own.remote'),
  read(shop, 'config', '--get', 'branch.own.merge'),
  call(shop, 'switch', '--no-track', '-c', 'free', 'origin/main'),
  read(shop, 'config', '--get', 'branch.free.remote'),
  call(shop, 'worktree', 'add', '-b', 'agent', 'tree', 'origin/main'),
  read(shop, 'config', '--get', 'branch.agent.merge'),
  call(shop, 'worktree', 'remove', 'tree'),
  // An id nobody knows.
  read(shop, 'rev-parse', '--verify', '--quiet', '1234567890'.repeat(4)),
  read(shop, 'rev-parse', '--verify', '--quiet', `${'1234567890'.repeat(4)}^{commit}`),
  call(shop, 'revert', '--no-edit', '1234567890'.repeat(4)),
  // The newest commit first: the one of the second parent here.
  call(shop, 'switch', 'main'),
  wait(Date.UTC(2026, 5, 7, 22, 20)),
  call(shop, 'commit', '--allow-empty', '-m', 'main'),
  wait(Date.UTC(2026, 5, 7, 22, 50)),
  call(shop, 'merge', '--no-ff', '--no-edit', 'feature/side'),
  call(shop, 'commit', '--allow-empty', '-m', 'after'),
  read(shop, 'log', '--format=%s %ct'),
  read(shop, 'log', '--first-parent', '--format=%s'),
  read(shop, 'log', '--first-parent', '--merges', '--format=%H %P', 'side~1..main'),
  read(shop, 'rev-list', '--no-merges', 'side..main'),
  read(shop, 'rev-list', '--first-parent', '--no-merges', 'side..main'),
  // Several names at once, of which git does not know one.
  read(shop, 'rev-list', '--ignore-missing', 'main', 'side', '^side~1', '^1234567890123456789012345678901234567890'),
  // Files that were renamed and not changed, one of them twice over.
  lose('till.txt'),
  write(shop, 'moved.txt', till('side')),
  call(shop, 'add', '-A'),
  write(shop, 'other.txt', 'other\n'),
  read(shop, 'status', '--porcelain'),
  read(shop, 'status', '--porcelain', '-z'),
  read(shop, 'diff', '--name-only', 'HEAD'),
  read(shop, 'diff', '--numstat', 'HEAD'),
  read(shop, 'diff', '--numstat', '-z', 'HEAD'),
  write(shop, 'moved.txt', till('moved')),
  read(shop, 'status', '--porcelain', '-z'),
  // The branch that is checked out goes by its ref too, and leaves every file as new.
  call(shop, 'update-ref', '-d', 'refs/heads/main', 'main'),
  read(shop, 'rev-parse', '--verify', '--quiet', 'HEAD'),
]

const reflog = read(shop, 'log', '-g', '--branches', '--remotes', '--format=%gD %H')
const written = (...range: readonly string[]): Step => read(shop, 'log', '--no-show-signature', '--no-merges', '--format=%s %at %ae %ct', ...range)

/** What Git records of a change that its author rewrites, here or on the remote. */
const rewriting: readonly Step[] = [
  write(shop, 'till.txt', till('two')),
  call(shop, 'add', '-A'),
  call(shop, 'commit', '-m', 'first'),
  reflog,
  wait(Date.UTC(2026, 0, 3)),
  call(shop, 'switch', '-c', 'side'),
  write(shop, 'till.txt', till('side')),
  call(shop, 'commit', '-am', 'side'),
  wait(Date.UTC(2026, 0, 4)),
  call(shop, 'remote', 'add', 'origin', '../origin.git'),
  call(shop, 'push', '-u', 'origin', 'side'),
  wait(Date.UTC(2026, 0, 5)),
  // An amended commit keeps when it was written, and its message where no other is given.
  write(shop, 'till.txt', till('amended')),
  call(shop, 'add', '-A'),
  call(shop, 'commit', '--amend', '--no-edit'),
  written('main..side'),
  wait(Date.UTC(2026, 0, 6)),
  call(shop, 'commit', '--amend', '-m', 'side again'),
  written('main..side'),
  reflog,
  // Somebody else pushes anew what this one is not made from.
  wait(Date.UTC(2026, 0, 7)),
  { at: shop, moved: 'side', to: 'side' },
  reflog,
  call(shop, 'fetch', 'origin', '+refs/heads/side:refs/remotes/origin/side'),
  reflog,
  // A picked commit keeps it too, and so does one that takes its message from another. A branch that stays where it is notes nothing.
  wait(Date.UTC(2026, 0, 8)),
  call(shop, 'switch', '-c', 'picked', 'main'),
  call(shop, 'cherry-pick', 'side'),
  written('main..picked'),
  wait(Date.UTC(2026, 0, 9)),
  call(shop, 'reset', '--merge', 'main'),
  wait(Date.UTC(2026, 0, 10)),
  call(shop, 'reset', '--merge', 'main'),
  call(shop, 'commit', '--allow-empty', '-C', 'side'),
  written('main..picked'),
  reflog,
  // With a branch its reflog goes, and one of the same name begins anew.
  wait(Date.UTC(2026, 0, 11)),
  call(shop, 'switch', 'main'),
  call(shop, 'branch', '-D', 'side'),
  call(shop, 'switch', '--no-track', '-c', 'side', 'picked'),
  reflog,
]

/** The output with each commit's id as its number among those this git has named, since the two never give the same id. */
function numbered(output: string, named: string[]): string {
  return output.replace(/\b[0-9a-f]{40}\b/g, (id) => {
    if (!named.includes(id)) named.push(id)
    return `<commit ${String(named.indexOf(id))}>`
  })
}

/** The output of the real git with the repository's folder as the made-up one names it, and no reason in git's own words. */
const placed = (output: string): string =>
  output.replace(/(?:[A-Za-z]:)?\/[^\n\0]*orchestra-git-[^/]+\/shop/g, '/shop').replace(/^prunable .*$/gm, 'prunable')

/** Every file below the folder by its path, but for git's own and for one with a conflict, whose signs git names itself. */
function filesBelow(folder: string): Readonly<Record<string, string>> {
  const found = readdirSync(folder, { recursive: true, withFileTypes: true })
    .filter((entry) => entry.isFile())
    .map((entry) => join(entry.parentPath, entry.name))
    .map((path) => [path.slice(folder.length + 1).replaceAll('\\', '/'), readFileSync(path, 'utf8')] as const)
  return Object.fromEntries(found.filter(isCompared).sort())
}
const isCompared = ([path, text]: readonly [string, string]): boolean =>
  !/(?:^|\/)\.git(?:\/|$)/.test(path) && !text.includes('<<<<<<< ')

/** No setting of the machine reaches git: an empty file in this folder stands for the person's, and no variable is handed on. */
function settingsIn(folder: string): NodeJS.ProcessEnv {
  const none = join(folder, 'no-settings')
  writeFileSync(none, '')
  const kept = Object.entries(process.env).filter(([name]) => !name.toUpperCase().startsWith('GIT_'))
  // Git looks for the person's ignore file in this folder, which holds none.
  return { ...Object.fromEntries(kept), GIT_CONFIG_GLOBAL: none, GIT_CONFIG_NOSYSTEM: '1', XDG_CONFIG_HOME: folder }
}
const settings = [
  ['user.name', 'Ada'],
  ['user.email', 'ada@localhost'],
  ['core.autocrlf', 'false'],
] as const

/**
 * An exit code as it is compared. A `revert` or a `cherry-pick` whose commit is refused, by a hook or since no key signs it,
 * ended with 128 up to git 2.53 and ends with 1 in 2.56, and git's manual names no code for either command.
 */
const comparedCode = ([command = '']: readonly string[], exitCode: number | null): number | null =>
  /^(?:revert|cherry-pick)$/.test(command) && exitCode === 128 ? 1 : exitCode

/** Makes the steps in a scratch repository and in the made-up git, and compares the two after each. */
function compare(steps: readonly Step[]): void {
  const folder = mkdtempSync(join(tmpdir(), 'orchestra-git-'))
  try {
    const env = settingsIn(folder)
    const root = join(folder, 'shop')
    const real = (at: string, args: readonly string[], input = '') => {
      const { status, stdout, stderr } = spawnSync('git', args, { cwd: join(root, at), env, encoding: 'utf8', input })
      return { exitCode: status, stdout, stderr }
    }
    assert.equal(spawnSync('git', ['init', '-b', 'main', root], { env }).status, 0, 'git makes the scratch repository')
    const remote = join(folder, 'origin.git')
    assert.equal(spawnSync('git', ['init', '--bare', '-b', 'main', remote], { env }).status, 0, 'git makes the remote')
    for (const setting of settings) assert.equal(real(shop, ['config', ...setting]).exitCode, 0)

    const files = new Map<string, string>()
    const madeUp = makeGit(files)
    const folderOf = (at: string): string => (at === '' ? '/shop' : `/shop/${at}`)
    const stand = (time: number): void => {
      madeUp.clock.now = time
      // An hour ahead of UTC, as the made-up git writes each time.
      env.GIT_COMMITTER_DATE = `@${String(time / 1000)} +0100`
      env.GIT_AUTHOR_DATE = env.GIT_COMMITTER_DATE
    }
    stand(madeUp.clock.now)
    madeUp.run('/shop', ['init', '-b', 'main'])
    const named = { madeUp: [] as string[], real: [] as string[] }

    for (const [index, step] of steps.entries()) {
      const { at } = step
      const said = `step ${String(index + 1)}, ${JSON.stringify(step)}`
      if ('args' in step) {
        const idIn = (text: string, ids: readonly string[]): string =>
          text.replace(/<commit (\d+)>/g, (_all, place: string) => ids[Number(place)] ?? '')
        const idsIn = (ids: readonly string[]): readonly string[] => step.args.map((arg) => idIn(arg, ids))
        const fedTo = (ids: readonly string[]) => (step.stdin === undefined ? undefined : idIn(step.stdin, ids))
        const ours = madeUp.run(folderOf(at), idsIn(named.madeUp), fedTo(named.madeUp))
        // A file that a call writes lies in git's own folder, where the files are not compared.
        const theirs = real(
          at,
          idsIn(named.real).map((arg) => arg.replace('--output=/shop', `--output=${root}`)),
          fedTo(named.real),
        )
        const codes = [ours, theirs].map(({ exitCode }) => comparedCode(step.args, exitCode))
        assert.equal(codes[0], codes[1], `${said}: the exit code, where git said ${theirs.stderr}`)
        for (const text of madeUp.hooks.values()) {
          assert.equal(ours.stderr.includes(text), theirs.stderr.includes(text), `${said}: the words of the hook`)
        }
        if (step.isRead) {
          const output = numbered(ours.stdout.replace(/^prunable .*$/gm, 'prunable'), named.madeUp)
          assert.equal(output, numbered(placed(theirs.stdout), named.real), `${said}: the output`)
        }
        const written = step.args.find((arg) => arg.startsWith('--output=/shop/'))?.slice('--output=/shop/'.length)
        if (written !== undefined && ours.exitCode === 0) {
          const patch = readFileSync(join(root, written), 'utf8')
          const [lines, form] = step.args.includes('--binary')
            ? [[...patch.matchAll(/^diff --git a\/(.+) b\//gm)].map(([, path = '']) => path), 'the paths']
            : [patch.split('\n').filter((line) => /^(?:commit |diff --git |[-+](?!--|\+\+))/.test(line)), 'the changed lines']
          const expected = numbered(lines.map((line) => `${line}\n`).join(''), named.real)
          assert.equal(numbered(files.get(`/shop/${written}`) ?? '', named.madeUp), expected, `${said}: ${form} in the file`)
        }
      } else if ('time' in step) {
        stand(step.time)
      } else if ('dropped' in step) {
        madeUp.dropOnRemote('origin', step.dropped)
        const gone = spawnSync('git', ['update-ref', '-d', `refs/heads/${step.dropped}`], { cwd: remote, env })
        assert.equal(gone.status, 0, said)
      } else if ('moved' in step) {
        madeUp.moveOnRemote('origin', step.moved, madeUp.commitOf(step.to) ?? '')
        const given = spawnSync('git', ['fetch', '--force', root, `${step.to}:${step.moved}`], { cwd: remote, env })
        assert.equal(given.status, 0, said)
      } else if ('hook' in step) {
        const file = join(root, '.git', 'hooks', step.hook)
        if (step.says === null) {
          madeUp.hooks.delete(step.hook)
          rmSync(file)
        } else {
          madeUp.hooks.set(step.hook, step.says)
          mkdirSync(dirname(file), { recursive: true })
          writeFileSync(file, `#!/bin/sh\necho '${step.says}' >&2\nexit 1\n`, { mode: 0o755 })
        }
      } else if ('deleted' in step) {
        const lost = `/shop/${step.deleted}`
        for (const file of [...files.keys()]) if (file === lost || file.startsWith(`${lost}/`)) files.delete(file)
        rmSync(join(root, step.deleted), { recursive: true })
      } else {
        files.set(`${folderOf(at)}/${step.file}`, step.text)
        const file = join(root, at, step.file)
        mkdirSync(dirname(file), { recursive: true })
        writeFileSync(file, step.text)
      }
      for (const place of madeUp.checkouts().map(({ path }) => path.slice('/shop/'.length))) {
        if (!existsSync(join(root, place))) continue
        const status = ['status', '--porcelain', '--no-renames', '-z']
        assert.equal(madeUp.run(folderOf(place), status).stdout, real(place, status).stdout, `${said}: the status`)
      }
      const ours = [...files].map(([path, text]) => [path.slice('/shop/'.length), text] as const)
      assert.deepEqual(Object.fromEntries(ours.filter(isCompared).sort()), filesBelow(root), `${said}: the files`)
    }
  } finally {
    rmSync(folder, { recursive: true, force: true })
  }
}

const parts = { steps, overwriting, opening, locking, naming, comparing, following, undoing, losing, reading, freezing, rewriting }
for (const [name, part] of Object.entries(parts)) {
  test(`the made-up git of the tests answers as the real one does: ${name}`, () => {
    compare(part)
  })
}

/** A made-up key of Stripe's, put together here so that this file holds none, each number giving another. */
const keyOf = (number: number): string => ['sk', 'live', `${String(number)}Zq7Rw2Lx9Tb4Zq7Rw2Lx9Tb`].join('_')
const pem = (body: string): string =>
  [
    `${'-'.repeat(5)}BEGIN PRIVATE KEY${'-'.repeat(5)}`,
    'b3Blbn'.repeat(10),
    ...['1', '2'].map((line) => `${body}${line}`.repeat(8)),
    `${'-'.repeat(5)}END PRIVATE KEY${'-'.repeat(5)}`,
    '',
  ].join('\n')

test('what a push would publish is read from the real git, whatever the person set', () => {
  const folder = mkdtempSync(join(tmpdir(), 'orchestra-git-'))
  try {
    const env = settingsIn(folder)
    const root = join(folder, 'shop')
    const git = (...args: readonly string[]): string => {
      const { status, stdout, stderr } = spawnSync('git', args, { cwd: root, env, encoding: 'utf8' })
      assert.equal(status, 0, `git ${args.join(' ')}: ${stderr}`)
      return stdout.trim()
    }
    const commit = (message: string, files: Readonly<Record<string, string | Buffer | null>> = {}): void => {
      for (const [file, text] of Object.entries(files)) {
        if (text === null) rmSync(join(root, file))
        else writeFileSync(join(root, file), text)
      }
      git('add', '-A')
      git('commit', '--allow-empty', '-m', message)
    }
    /** Where the keys stand in what these revisions name and the place at `address` lacks, each commit by its subject. */
    const found = (revisions: readonly string[], address?: string): readonly string[] => {
      const listed = address === undefined ? '' : git('ls-remote', '--heads', '--tags', address)
      const input = knownInput(listed.match(/^\w{40,}/gm) ?? [])
      const shown = ({ kind, place }: Hit): string => {
        const subject = 'commit' in place ? git('log', '-1', '--format=%s', place.commit).slice(0, 6) : ''
        return [subject, place.at, 'file' in place ? place.file : '', 'line' in place ? place.line : '', kind].join(' ')
      }
      const log = spawnSync('git', logArgs(revisions), { cwd: root, env: { ...env, ...logEnv }, encoding: 'utf8', input })
      assert.equal(log.status, 0, log.stderr)
      return hitsInLog(log.stdout).map(shown).sort()
    }
    const there = '../origin.git'

    assert.equal(spawnSync('git', ['init', '--bare', join(folder, 'origin.git')], { env }).status, 0)
    assert.equal(spawnSync('git', ['init', '-b', 'main', root], { env }).status, 0)
    for (const setting of [
      ...settings,
      ['color.ui', 'always'],
      ['diff.noprefix', 'true'],
      ['diff.mnemonicPrefix', 'true'],
      ['diff.renames', 'false'],
      ['diff.context', '0'],
      ['diff.relative', 'true'],
      ['diff.suppressBlankEmpty', 'true'],
      ['log.showRoot', 'false'],
      ['log.showSignature', 'true'],
    ] as const)
      git('config', ...setting)
    git('remote', 'add', 'origin', '../origin.git')
    // The project takes its text files for binary ones, as many do a bundle.
    commit('marking', { '.gitattributes': '*.txt -diff\n' })
    commit('first', { 'old.ts':`a\nb\nc\nd\n${keyOf(0)}\n`, 'server.pem': pem('Zq7Rw2'), 'shop.txt': 'one\ntwo\n' })
    git('push', 'origin', 'main')
    // What is there already stays unread, and a first push to a place that holds nothing reads the whole past.
    assert.deepEqual(found(['main'], there), [])
    const past = ['first line old.ts 5 Stripe', 'first line server.pem 1 private key']
    assert.deepEqual(found(['main']), past)

    git('switch', '-c', 'added')
    // The second file is as PowerShell writes one by `>`.
    commit('adding', { 'pay me.ts': `a\n\n${keyOf(1)}\n`, 'out.log': Buffer.from(`\uFEFFa\n${keyOf(6)}\n`, 'utf16le') })
    commit('taking', { 'pay me.ts': 'a\n\n' })
    commit(`saying\n\nwith ${keyOf(2)}`)
    commit('naming', { [`${keyOf(3)}.txt`]: '', 'bread.bin': 'a\0b' })
    commit('moving', { [`${keyOf(3)}.txt`]: null, 'bread.bin': null, [`${keyOf(4)}.bin`]: 'a\0b' })
    const added = [
      'adding line out.log 2 Stripe',
      'adding line pay me.ts 3 Stripe',
      'moving fileName   Stripe',
      'naming fileName   Stripe',
      'saying message  3 Stripe',
    ]
    assert.deepEqual(found(['added'], there), added)
    assert.deepEqual(found(['added~1'], there), added.filter((one) => !one.startsWith('moving')))

    // A file that holds a public key is moved and changed elsewhere, and the body of a private key is another one below
    // the same first two lines.
    git('switch', '-c', 'near', 'main')
    commit('nearby', { 'old.ts': null, 'new.ts': `a\nb\nc\nd2\n${keyOf(0)}\n` })
    assert.deepEqual(found(['near'], there), [])
    commit('second', { 'server.pem': pem('Kx9Tb4') })
    assert.deepEqual(found(['near'], there), ['second line server.pem 3 private key'])

    // A merge is read for what it adds itself.
    git('switch', '-c', 'merged', 'main')
    commit('ours', { 'shop.txt': 'one\ntwo\nthree\n' })
    git('merge', '--no-ff', '--no-commit', 'added')
    commit('merged', { 'shop.txt': `one\ntwo\nthree\n${keyOf(5)}\n` })
    git('push', 'origin', 'added')
    assert.deepEqual(found(['merged'], there), ['merged line shop.txt 4 Stripe'])
    git('switch', 'main')
    git('tag', '-a', 'v1', '-m', `v1\n\n${keyOf(7)}`, 'merged')
    // A tag has a text of its own, which the log does not hold.
    const messages = refsIn(git('for-each-ref', refForm, 'refs/heads/main', 'refs/tags')).map(({ name, message }) => [
      name,
      findKeys(message).map(({ kind }) => kind),
    ])
    assert.deepEqual(messages, [
      ['refs/heads/main', []],
      ['refs/tags/v1', ['Stripe']],
    ])
    assert.deepEqual(found(['main', '--tags'], there), ['merged line shop.txt 4 Stripe'])
    assert.deepEqual(found(['--branches', '--tags'], there), [
      'merged line shop.txt 4 Stripe',
      'second line server.pem 3 private key',
    ])
  } finally {
    rmSync(folder, { recursive: true, force: true })
  }
})

test('a submodule in a worktree is listed, shown as changed and in the way as the real one is', () => {
  const folder = mkdtempSync(join(tmpdir(), 'orchestra-git-'))
  try {
    const env = settingsIn(folder)
    const [library, root] = [join(folder, 'library'), join(folder, 'shop')]
    const inTree = join(root, 'tree')
    const real = (cwd: string, ...args: readonly string[]) => {
      const { status, stdout } = spawnSync('git', args, { cwd, env, encoding: 'utf8' })
      return { exitCode: status, stdout }
    }
    const make = (cwd: string, ...args: readonly string[]): void => {
      assert.equal(real(cwd, ...args).exitCode, 0, args.join(' '))
    }
    for (const path of [library, root]) {
      make(folder, 'init', '-b', 'main', path)
      for (const setting of settings) make(path, 'config', ...setting)
      writeFileSync(join(path, 'changed.txt'), 'old\n')
      make(path, 'add', '-A')
      make(path, 'commit', '-m', 'first')
    }
    const files = new Map([['/shop/changed.txt', 'old\n']])
    const madeUp = makeGit(files)
    const run = (at: string, ...args: readonly string[]) => madeUp.run(at, args)
    for (const args of [
      ['init', '-b', 'main'],
      ['add', '-A'],
      ['commit', '-m', 'first'],
    ])
      run('/shop', ...args)
    make(root, '-c', 'protocol.file.allow=always', 'submodule', 'add', library, 'lib')
    make(root, 'commit', '-m', 'library')
    make(root, 'worktree', 'add', '-b', 'agent', 'tree')
    run('/shop', 'worktree', 'add', '-b', 'agent', 'tree')
    const list = ['submodule', 'status', '--recursive']
    // Before it is checked out git names it with a "-", and the made-up one knows none.
    assert.match(real(inTree, ...list).stdout, /^-/)
    make(inTree, '-c', 'protocol.file.allow=always', 'submodule', 'update', '--init')

    const compareTree = (state: 'clean' | 'changed' | 'moved'): void => {
      madeUp.submodules.set('/shop/tree/lib', state)
      for (const [at, ...args] of [
        ['', 'status', '--porcelain', '-z'],
        ['', 'status', '--porcelain', '-z', '--ignore-submodules=dirty'],
        ['/lib', 'status', '--porcelain'],
        ['', ...list],
        ['/..', 'worktree', 'remove', 'tree'],
      ] as const) {
        const [ours, theirs] = [
          run(join('/shop/tree', at).replaceAll('\\', '/'), ...args),
          real(join(inTree, at), ...args),
        ]
        const plain = (text: string): string =>
          text.replace(/[0-9a-f]{40}/, '<commit>').replace(/ \(.*\)$/m, ' (<name>)')
        assert.deepEqual(
          [ours.exitCode, plain(ours.stdout)],
          [theirs.exitCode, plain(theirs.stdout)],
          `${state}: ${args.join(' ')}`,
        )
      }
    }
    compareTree('clean')
    writeFileSync(join(inTree, 'lib', 'changed.txt'), 'new\n')
    compareTree('changed')
    for (const setting of settings) make(join(inTree, 'lib'), 'config', ...setting)
    make(join(inTree, 'lib'), 'commit', '-am', 'second')
    compareTree('moved')
    const forced = ['worktree', 'remove', '--force', 'tree']
    assert.deepEqual([run('/shop', ...forced).exitCode, real(root, ...forced).exitCode], [0, 0])
    assert.deepEqual([files.has('/shop/tree/.git'), existsSync(inTree)], [false, false])
  } finally {
    rmSync(folder, { recursive: true, force: true })
  }
})

test('a link is an entry of its own, as the real one takes it', { skip: process.platform === 'win32' }, () => {
  const folder = mkdtempSync(join(tmpdir(), 'orchestra-git-'))
  try {
    const env = settingsIn(folder)
    const root = join(folder, 'shop')
    assert.equal(spawnSync('git', ['init', '-b', 'main', root], { env }).status, 0)
    for (const setting of settings) spawnSync('git', ['config', ...setting], { cwd: root, env })
    const files = new Map([['/shop/.gitignore', 'node_modules/\nleft\n']])
    writeFileSync(join(root, '.gitignore'), 'node_modules/\nleft\n')
    const links = new Map<string, string | null>()
    for (const [name, lead] of [
      ['node_modules', '/'],
      ['kept', '/'],
      ['left', '/'],
      ['gone', '/no/such/folder'],
    ] as const) {
      symlinkSync(lead, join(root, name))
      links.set(`/shop/${name}`, lead)
    }
    const madeUp = makeGit(files, links)
    madeUp.run('/shop', ['init', '-b', 'main'])
    const steps = [
      ['status', '--porcelain', '-z', '-uall'],
      ['add', '-A'],
      ['ls-files', '-z'],
      ['commit', '-m', 'links'],
      ['worktree', 'add', '-b', 'agent', 'tree'],
      ['worktree', 'remove', 'tree'],
      ['status', '--porcelain', '-z', '-uall'],
    ]
    for (const args of steps) {
      const theirs = spawnSync('git', args, { cwd: root, env, encoding: 'utf8' })
      const ours = madeUp.run('/shop', args)
      assert.equal(ours.exitCode, theirs.status, args.join(' '))
      if (/^(?:status|ls-files)$/.test(args[0] ?? '')) assert.equal(ours.stdout, theirs.stdout, args.join(' '))
      const isThere = lstatSync(join(root, 'tree', 'kept'), { throwIfNoEntry: false })?.isSymbolicLink() === true
      assert.equal(links.has('/shop/tree/kept'), isThere, `${args.join(' ')}: the link in the worktree`)
    }
  } finally {
    rmSync(folder, { recursive: true, force: true })
  }
})
