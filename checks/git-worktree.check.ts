// The made-up git beside the real one in worktrees: a landing made in one, one that a reader is given, one that is lost, and
// a submodule and links in one.

import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { existsSync, lstatSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import { refForm } from '../mod/core/push-log.ts'
import { makeGit } from '../tests/git.ts'
import {
  call,
  forked,
  lose,
  mergeSide,
  read,
  refuse,
  settings,
  settingsIn,
  shop,
  type Step,
  testSteps,
  till,
  tree,
  write,
} from './git-steps.ts'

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
  // A range of commits, and one that holds none.
  ...['side~1..made', 'main..main'].map((range) => call(shop, 'log', '--format=commit %H', kept, range)),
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

testSteps({ following, freezing, losing })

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
