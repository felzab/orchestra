// What of a work is still to be checked, by its record and by what Git counts.
import type { EngineInterface } from 'claude-code'
import { type Changes, changesIn } from '../core/changed-lines.ts'
import { type Due, dueOf, spanOfCheck, uncheckedFrom } from '../core/check.ts'
import type { Work } from '../core/work.ts'
import { ask } from './git.ts'

/** What changed between two commits, or `null` where Git does not know one of them. */
export async function countChanges($: EngineInterface, folder: string, from: string | null, to: string): Promise<Changes | null> {
  if (from === null) return null
  // A moved file is told as one whatever the person set for git's own output.
  const printed = await ask($, folder, ['diff', '--numstat', '-z', '--find-renames', from, to])
  return printed === null ? null : changesIn(printed)
}

export interface Unchecked {
  readonly due: Due | null
  /** What nobody has looked at, or `null` where no commit tells it. */
  readonly since: Changes | null
}

export async function readUnchecked($: EngineInterface, work: Work): Promise<Unchecked> {
  const since = await countChanges($, work.folder, uncheckedFrom(work), 'HEAD')
  const span = spanOfCheck(work)
  const checked = span === null ? null : await countChanges($, work.folder, span.from, span.to)
  return { due: dueOf(work, since, checked?.lines ?? null), since }
}
