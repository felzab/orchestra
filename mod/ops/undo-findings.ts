// The findings that were closed by work which is taken back or given up.
import type { EngineInterface } from 'claude-code'
import { workFile, workFolder } from '../core/paths.ts'
import { asWork } from '../core/records.ts'
import type { Scope, UndoPart } from '../core/types.ts'
import { ask } from '../io/git.ts'
import { readOpen, reopenFixed } from '../io/ledger.ts'
import { readJson } from '../io/store.ts'
import { leaveOpen } from '../io/waiting.ts'
import { endUnwritten } from '../io/work.ts'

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
export async function commitsBehind(
  $: EngineInterface,
  folder: string,
  base: string,
  tip: string,
): Promise<readonly string[]> {
  const listed = await ask($, folder, ['rev-list', `${base}..${tip}`])
  return listed.split('\n').filter((line) => line !== '')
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
  const findings = items.filter(({ kind }) => kind === 'finding')
  const left = await leaveOpen($, scope, work, findings)
  return left.map(({ written }) => endUnwritten(written)).find((one) => one !== null)?.text ?? null
}
