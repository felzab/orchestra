// What a push would publish, as the program reads it from the real git.

import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import { type Hit, hitsInLog, knownInput, logArgs, logEnv, refForm, refsIn } from '../mod/core/push-log.ts'
import { findKeys } from '../mod/core/secrets.ts'
import { settings, settingsIn } from './git-steps.ts'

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
