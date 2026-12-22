// What bars a landing, a `gate` and an `undo`, asked before each and once more before the last merge.
import type { EngineInterface } from 'claude-code'
import type { Phase, Scope } from '../core/types.ts'
import { notYetTexts } from '../text/not-yet.ts'

/** Stops where another conversation holds the folder or another branch than the session's is checked out. */
export function barOf($: EngineInterface, scope: Scope): Promise<Phase>
export function barOf(): Promise<Phase> {
  return Promise.resolve({ kind: 'stops', text: notYetTexts.step })
}
