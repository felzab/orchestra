// What a commit changed, asked of git: its paths and the number of its lines.
import type { EngineInterface } from 'claude-code'
import { countLines } from '../core/changed-lines.ts'
import { ask } from './git.ts'

/** Each path that differs between two commits, both of a moved file, by its name as it is. */
export async function changedPaths(
  $: EngineInterface,
  folder: string,
  from: string,
  to: string,
): Promise<readonly string[]> {
  const listed = await ask($, folder, ['diff', '--name-only', '--no-renames', '-z', from, to], 'throws')
  return listed.split('\0').filter((path) => path !== '')
}

/** How many lines a commit with one parent changed. The lines of a new file are among git's own numbers here. */
export async function countCommit($: EngineInterface, folder: string, commit: string): Promise<number> {
  return countLines(await ask($, folder, ['diff', '--numstat', `${commit}^`, commit], 'throws'), [])
}
