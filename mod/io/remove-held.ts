// The files in `held/` that name a work which is removed.
import type { EngineInterface } from 'claude-code'
import type { Phase, Scope } from '../core/types.ts'
import { notYetTexts } from '../text/not-yet.ts'

/** Deletes the one that names this work, or all of them for `null`. Where one cannot go, nothing else may be deleted. */
export function takeHeld($: EngineInterface, scope: Scope, work: string | null): Promise<Phase>
export function takeHeld(): Promise<Phase> {
  return Promise.resolve({ kind: 'stops', text: notYetTexts.step })
}
