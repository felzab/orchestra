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
      const unwritten = await reopenBehind($, scope, work, `${landing}^1`, landing)
      if (unwritten !== null) throw new Error(unwritten)
      return null
    },
  }
}

/**
 * Opens again each finding of the work that was closed as fixed by a commit that `tip` holds and `base` does not. A work
 * that has ended hands its open findings to the project's list, where alone somebody sees them. It gives the
 * sentence on a write that did not go through, or `null`.
 */
export async function reopenBehind(
  $: EngineInterface,
  scope: Scope,
  work: string,
  base: string,
  tip: string,
): Promise<string | null> {
  const listed = await ask($, scope.place.workspace, ['rev-list', `${base}..${tip}`])
  for (const commit of listed.split('\n').filter((line) => line !== '')) {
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
