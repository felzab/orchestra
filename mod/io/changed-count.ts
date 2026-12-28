// What a commit changed, asked of git: its paths and the number of its lines.
import type { EngineInterface } from 'claude-code'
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
