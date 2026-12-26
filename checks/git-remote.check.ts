// The made-up git beside the real one in the branches of a remote and the order of commits, and what a push would publish as
// the program reads it from the real one.

import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import { type Hit, hitsInLog, knownInput, logArgs, logEnv, refForm, refsIn } from '../mod/core/push-log.ts'
import { pushSettings } from '../mod/core/pushed.ts'
import { findKeys } from '../mod/core/secrets.ts'
import {
  call,
  forked,
  lose,
  read,
  settings,
  settingsIn,
  shop,
  type Step,
  testSteps,
  till,
  wait,
  write,
} from './git-steps.ts'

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

testSteps({ reading })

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
