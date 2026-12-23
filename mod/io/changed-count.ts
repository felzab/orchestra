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
  return countLines(await ask($, folder, ['diff', '--numstat', `${commit}^`, commit], 'throws'), [])
}
