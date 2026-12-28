// What was changed between two commits, asked of git.
import type { EngineInterface } from 'claude-code'
import { type Changes, changesIn } from '../core/changed-lines.ts'
import { ask } from './git.ts'

/** What changed between two commits. A moved file is named by both its names, whatever the person set for Git's own output. */
export async function readChanges($: EngineInterface, folder: string, from: string, to: string): Promise<Changes> {
  return changesIn(await ask($, folder, ['diff', '--numstat', '-z', '--find-renames', from, to]))
}
