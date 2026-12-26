// What a commit changed, asked of git: its paths and the number of its lines.
import type { EngineInterface } from 'claude-code'
import { countLines } from '../core/changed-lines.ts'
import { ask } from './git.ts'

/** Each path that differs between two commits, both of a moved file, by its name as it is, of `only` where some are given. */
export async function changedPaths(
  $: EngineInterface,
  folder: string,
  from: string,
  to: string,
  only: readonly string[] = [],
): Promise<readonly string[]> {
  const options = ['--literal-pathspecs', 'diff', '--name-only', '--no-renames', '-z']
  const listed = await ask($, folder, [...options, from, to, ...behindDashes(only)], 'throws')
  return listed.split('\0').filter((path) => path !== '')
}

/** The paths a call of git is about, or nothing for all of them. */
export const behindDashes = (paths: readonly string[]): readonly string[] => (paths.length === 0 ? [] : ['--', ...paths])

/** Git's id of all that a commit holds: the same for a commit that was made anew with the same files. */
export async function treeAt($: EngineInterface, folder: string, commit: string): Promise<string> {
  return (await ask($, folder, ['rev-parse', '--verify', `${commit}^{tree}`])).trim()
}

/** How many lines a commit with one parent changed. The lines of a new file are among git's own numbers here. */
export async function countCommit($: EngineInterface, folder: string, commit: string): Promise<number> {
  return countLines(await numbersOf($, folder, commit), [])
}

/**
 * How many lines of each file changed between two commits, by its name as it is, 0 for one whose lines git does not count. A moved
 * file stands under its new name alone.
 */
export async function countByPath($: EngineInterface, folder: string, from: string, to: string): Promise<ReadonlyMap<string, number>> {
  const numbers = await ask($, folder, ['diff', '--numstat', '-z', from, to], 'throws')
  // Behind the numbers of a moved file stand an empty name, the old one and the new one: https://git-scm.com/docs/git-diff, "Other diff formats".
  const entries = numbers.matchAll(/(\d+|-)\t(\d+|-)\t(?:\0[^\0]+\0)?([^\0]+)\0/gy)
  return new Map([...entries].map(([, added, deleted, path = '']) => [path, added === '-' ? 0 : Number(added) + Number(deleted)]))
}

function numbersOf($: EngineInterface, folder: string, commit: string): Promise<string> {
  return ask($, folder, ['diff', '--numstat', `${commit}^`, commit], 'throws')
}

/**
 * How many lines these commits changed together, by what each changed of its first parent. `null` where one of them changed a
 * file whose lines git does not count, such as a workbook or a picture, since the sum then says nothing of how much changed.
 */
export async function countAll($: EngineInterface, folder: string, commits: readonly string[]): Promise<number | null> {
  const all = await Promise.all(commits.map((commit) => numbersOf($, folder, commit)))
  // Git gives a hyphen in the place of each number.
  return all.some((numbers) => /^-\t-\t/m.test(numbers)) ? null : all.reduce((sum, numbers) => sum + countLines(numbers, []), 0)
}
