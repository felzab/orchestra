// What an undo takes back beside the files.
import type { EngineInterface } from 'claude-code'
import { isOfKind, type LogFields, type LogLine } from '../core/records.ts'
import { isIn } from '../io/git.ts'

export type Landed = LogFields<'landed'> & Pick<LogLine, 'session'>
export type TakenBack = LogFields<'undone'>

export const landingsIn = (lines: readonly LogLine[]): readonly Landed[] =>
  lines.filter((line) => isOfKind(line, 'landed'))
export const undosIn = (lines: readonly LogLine[]): readonly TakenBack[] =>
  lines.filter((line) => isOfKind(line, 'undone'))

/**
 * The landing a commit is or leads to, through each undo between, and how many of them there are, or `null`. `all` holds
 * several behind the undo of a change of several commits, which the coordinator made itself.
 */
export function leadOf(
  landings: readonly Landed[],
  undos: readonly TakenBack[],
  commit: string,
): { readonly landed: Landed; readonly all: readonly Landed[]; readonly undos: number } | null {
  let at: readonly string[] = [commit]
  // Two lines edited by hand may lead to one another.
  for (let count = 0; count <= undos.length; count += 1) {
    const [first, ...others] = landings.filter((one) => at.includes(one.commit))
    if (first !== undefined) return { landed: first, all: [first, ...others], undos: count }
    at = undos.filter(({ revert }) => at.includes(revert)).map(({ landing }) => landing)
  }
  return null
}

/** Whether a commit is not taken back, by the log's undos: one that was taken back in its turn counts no more. */
export const isStanding = (undos: readonly TakenBack[], commit: string): boolean =>
  // The undo of an undo comes behind it, so the walk ends whatever a hand wrote there.
  !undos.some(({ landing, revert }, at) => landing === commit && isStanding(undos.slice(at + 1), revert))

/**
 * These commits, the newest first. They are given as the log has them, where two of one change can stand the other way
 * round, since the coordinator may record the older one later.
 */
export async function newestFirst(
  $: EngineInterface,
  folder: string,
  commits: readonly string[],
): Promise<readonly string[]> {
  const sorted: string[] = []
  for (const commit of commits) {
    let at = 0
    for (const other of sorted) {
      // Of a commit git does not know any more the log's order counts.
      if (!(await isIn($, folder, commit, other, 'no'))) break
      at += 1
    }
    sorted.splice(at, 0, commit)
  }
  return sorted
}
