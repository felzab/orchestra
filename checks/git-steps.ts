// Holds the made-up git of the tests to the real one: the same steps in a scratch repository and in tests/git.ts end with
// the same exit code, but where git changed it between releases, and leave the same status and files, and what a program
// reads of an answer is the same. Git's wording is compared nowhere, since it changes with the release. A call at which the
// made-up one throws has no step here: its case is in tests/git.test.ts.
//
// The steps themselves stand in the files git-*.check.ts beside this one, which Node's runner starts side by side.

import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { test } from 'node:test'
import { makeGit } from '../tests/git.ts'

/**
 * One step in the folder `at` below the repository's own: a file that is written there, a file or folder that is deleted
 * without git, the time from which on commits are made, a branch that the remote alone loses, a hook that refuses with this
 * text or no longer does, or a call of git with `stdin`, whose output is compared where it is made for a program to read. An
 * argument or a `stdin` with `<commit 1>` has the id there that `numbered` calls so.
 */
export type Step = { readonly at: string } & (
  | { readonly file: string; readonly text: string }
  | { readonly deleted: string }
  | { readonly time: number }
  | { readonly dropped: string }
  | { readonly hook: string; readonly says: string | null }
  | { readonly args: readonly string[]; readonly isRead?: true; readonly stdin?: string }
)

export const shop = ''
export const tree = 'tree'
export const call = (at: string, ...args: readonly string[]): Step => ({ at, args })
export const read = (at: string, ...args: readonly string[]): Step => ({ at, args, isRead: true })
export const feed = (at: string, paths: readonly string[], ...args: readonly string[]): Step => ({
  at,
  args: [...args, '--pathspec-from-file=-', '--pathspec-file-nul'],
  stdin: paths.map((path) => `${path}\0`).join(''),
})
export const write = (at: string, file: string, text: string): Step => ({ at, file, text })
export const lose = (deleted: string): Step => ({ at: shop, deleted })
export const refuse = (hook: string, says: string | null): Step => ({ at: shop, hook, says })
export const wait = (time: number): Step => ({ at: shop, time })

export const till = (line: string): string => `one\n${line}\nthree\n`

/** On `main` and on `side` the same line was changed, `side` holds `new.txt` besides, and `kept.txt` stands on both. */
export const forked: readonly Step[] = [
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
export const mergeSide = ['merge', '--no-ff', '--no-edit', 'side'] as const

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
export function settingsIn(folder: string): NodeJS.ProcessEnv {
  const none = join(folder, 'no-settings')
  writeFileSync(none, '')
  const kept = Object.entries(process.env).filter(([name]) => !name.toUpperCase().startsWith('GIT_'))
  // Git looks for the person's ignore file in this folder, which holds none.
  return { ...Object.fromEntries(kept), GIT_CONFIG_GLOBAL: none, GIT_CONFIG_NOSYSTEM: '1', XDG_CONFIG_HOME: folder }
}
export const settings = [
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

/** One test for each list of steps, by its name. */
export function testSteps(parts: Readonly<Record<string, readonly Step[]>>): void {
  for (const [name, part] of Object.entries(parts)) {
    test(`the made-up git of the tests answers as the real one does: ${name}`, () => {
      compare(part)
    })
  }
}
