// The findings that were closed by work which is taken back or given up.
import type { EngineInterface } from 'claude-code'
import { isOfKind, type LogLine } from '../core/records.ts'
import { isIn } from '../io/git.ts'
import { isStanding, undosIn } from './undo-parts.ts'

/**
 * Those of these commits whose work was taken back, or given up without ever being merged, so that what was mended there is
 * not mended any more. `base` is what holds the session's work. A commit Git does not know any more counts as neither.
 */
export async function findGone(
  $: EngineInterface,
  folder: string,
  base: string,
  lines: readonly LogLine[],
  commits: readonly string[],
): Promise<readonly string[]> {
  const undos = undosIn(lines)
  const tips = lines.filter((line) => isOfKind(line, 'discarded')).flatMap(({ branches }) => branches.map(({ tip }) => tip))
  const isWithin = (commit: string, other: string): Promise<boolean> => isIn($, folder, commit, other, 'no')
  const isGone = async (commit: string): Promise<boolean> => {
    for (const { landing } of undos) {
      if (isStanding(undos, landing) || !(await isWithin(commit, landing))) continue
      if (!(await isWithin(commit, `${landing}^1`))) return true
    }
    for (const tip of tips) if (await isWithin(commit, tip)) return !(await isWithin(commit, base))
    return false
  }
  const gone: string[] = []
  for (const commit of new Set(commits)) if (await isGone(commit)) gone.push(commit)
  return gone
}
