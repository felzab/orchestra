// The findings a landing had closed, once it is taken back.
import type { EngineInterface } from 'claude-code'
import type { UndoPart } from '../core/types.ts'
import { reopenFixed } from '../io/ledger.ts'
import { endUnwritten } from '../io/work.ts'

/** Opens again each finding that the landing had closed as fixed. */
export function fixedPart($: EngineInterface): UndoPart {
  return {
    name: 'findings',
    run: async ({ scope, work, landing, isUndoOfUndo }) => {
      if (isUndoOfUndo) return null
      const unwritten = endUnwritten(await reopenFixed($, scope, landing, work))
      if (unwritten !== null) throw new Error(unwritten.text)
      return null
    },
  }
}
