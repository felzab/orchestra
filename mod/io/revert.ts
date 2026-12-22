// The commit that takes a landing back.
import type { EngineInterface } from 'claude-code'
import type { Phase, Scope } from '../core/types.ts'
import { notYetTexts } from '../text/not-yet.ts'

/** Reverts the landing of this commit, or leaves every file as it was and says what stood in the way. */
export function revert($: EngineInterface, scope: Scope, landing: string): Promise<Phase<{ readonly commit: string }>>
export function revert(): Promise<Phase<{ readonly commit: string }>> {
  return Promise.resolve({ kind: 'stops', text: notYetTexts.step })
}
