// Holds the made-up git of the tests to the real one: the same steps in a scratch repository and in tests/git.ts end with
// the same exit code, but where git changed it between releases, and leave the same status and files, and what a program
// reads of an answer is the same. Git's wording is compared nowhere, since it changes with the release. A call at which the
// made-up one throws has no step here.
//
// The steps themselves stand in git-made-up.check.ts beside this one.

import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { test } from 'node:test'
import { makeGit } from '../tests/git.ts'

/**
 * One step in the folder `at` below the repository's own: a file that is written there or deleted without git, or a call of
 * git, whose output is compared where it is made for a program to read. An argument with `<commit 1>` has the id there that
 * `numbered` calls so.
 */
export type Step = { readonly at: string } & (
  | { readonly file: string; readonly text: string | null }
  | { readonly args: readonly string[]; readonly isRead?: true }
)

export const shop = ''
export const tree = 'tree'
export const call = (at: string, ...args: readonly string[]): Step => ({ at, args })
export const read = (at: string, ...args: readonly string[]): Step => ({ at, args, isRead: true })
export const write = (at: string, file: string, text: string): Step => ({ at, file, text })
export const lose = (at: string, file: string): Step => ({ at, file, text: null })

/** The output with each commit's id as its number among those this git has named, since the two never give the same id. */
function numbered(output: string, named: string[]): string {
  return output.replace(/\b[0-9a-f]{40}\b/g, (id) => {
    if (!named.includes(id)) named.push(id)
    return `<commit ${String(named.indexOf(id))}>`
  })
}

/** The output of the real git with the repository's folder as the made-up one names it. */
const placed = (output: string): string =>
  output.replace(/(?:[A-Za-z]:)?\/[^\n\0]*orchestra-git-[^/]+\/shop/g, '/shop')

/** Every file below the folder by its path, but for git's own. */
function filesBelow(folder: string): Readonly<Record<string, string>> {
  const found = readdirSync(folder, { recursive: true, withFileTypes: true })
    .filter((entry) => entry.isFile())
    .map((entry) => join(entry.parentPath, entry.name))
    .map((path) => [path.slice(folder.length + 1).replaceAll('\\', '/'), readFileSync(path, 'utf8')] as const)
  return Object.fromEntries(found.filter(isCompared).sort())
}
const isCompared = ([path]: readonly [string, string]): boolean => !/(?:^|\/)\.git(?:\/|$)/.test(path)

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

/** Makes the steps in a scratch repository and in the made-up git, and compares the two after each. */
function compare(steps: readonly Step[]): void {
  const folder = mkdtempSync(join(tmpdir(), 'orchestra-git-'))
  try {
    const env = settingsIn(folder)
    const root = join(folder, 'shop')
    const real = (at: string, args: readonly string[]) => {
      const { status, stdout, stderr } = spawnSync('git', args, { cwd: join(root, at), env, encoding: 'utf8' })
      return { exitCode: status, stdout, stderr }
    }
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
        const idsIn = (ids: readonly string[]): readonly string[] =>
          step.args.map((arg) => arg.replace(/<commit (\d+)>/g, (_all, place: string) => ids[Number(place)] ?? ''))
        const ours = madeUp.run(folderOf(at), idsIn(named.madeUp))
        const theirs = real(at, idsIn(named.real))
        assert.equal(ours.exitCode, theirs.exitCode, `${said}: the exit code, where git said ${theirs.stderr}`)
        if (step.isRead) {
          const output = numbered(ours.stdout, named.madeUp)
          assert.equal(output, numbered(placed(theirs.stdout), named.real), `${said}: the output`)
        }
      } else {
        const [path, file] = [`${folderOf(at)}/${step.file}`, join(root, at, step.file)]
        if (step.text === null) {
          files.delete(path)
          rmSync(file)
        } else {
          files.set(path, step.text)
          mkdirSync(dirname(file), { recursive: true })
          writeFileSync(file, step.text)
        }
      }
      for (const place of [shop, tree].filter((one) => existsSync(join(root, one)))) {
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
