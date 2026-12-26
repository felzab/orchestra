// The findings that were closed by work which is taken back or given up.
import type { EngineInterface } from 'claude-code'
import { workFile, workFolder } from '../core/paths.ts'
import { asWork, isOfKind, type LogLine } from '../core/records.ts'
import type { Scope, UndoPart } from '../core/types.ts'
import { ask, isIn } from '../io/git.ts'
import { readOpen, reopenFixed } from '../io/ledger.ts'
import { readJson } from '../io/store.ts'
import { leaveOpen } from '../io/waiting.ts'
import { endUnwritten } from '../io/work.ts'
import { outlives } from './end-waiting.ts'
import { isStanding, undosIn } from './undo-parts.ts'

/** Opens again each finding that the landing, or a reading of what it brought, had closed as fixed. */
export function fixedPart($: EngineInterface): UndoPart {
  return {
    name: 'findings',
    run: async ({ scope, work, landing, isUndoOfUndo }) => {
      if (isUndoOfUndo) return null
      const commits = await commitsBehind($, scope.place.workspace, `${landing}^1`, landing)
      const unwritten = await reopenClosed($, scope, work, commits)
      if (unwritten !== null) throw new Error(unwritten)
      return null
    },
  }
}

/** The commits that `tip` holds and `base` does not. */
async function commitsBehind(
  $: EngineInterface,
  folder: string,
  base: string,
  tip: string,
): Promise<readonly string[]> {
  const listed = await ask($, folder, ['rev-list', `${base}..${tip}`])
  return listed.split('\n').filter((line) => line !== '')
}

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

/**
 * Opens again each finding of the work that one of these commits closed as fixed. A work that has ended hands its open
 * findings to the project's list, where alone somebody sees them. It gives the sentence on a write that did not go
 * through, or `null`.
 */
export async function reopenClosed(
  $: EngineInterface,
  scope: Scope,
  work: string,
  commits: readonly string[],
): Promise<string | null> {
  for (const commit of commits) {
    const unwritten = endUnwritten(await reopenFixed($, scope, commit, work))
    if (unwritten !== null) return unwritten.text
  }
  const record = await readJson($, workFile(workFolder(scope.place.roots, work)), asWork)
  if (record.kind !== 'found' || record.value.end === null) return null
  const { items } = await readOpen($, scope, work)
  const findings = items.filter((entry) => entry.kind === 'finding' && outlives(entry))
  const left = await leaveOpen($, scope, work, findings)
  return left.map(({ written }) => endUnwritten(written)).find((one) => one !== null)?.text ?? null
}
