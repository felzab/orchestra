// What goes once an agent's work has landed.
import type { EngineInterface } from 'claude-code'
import type { Landing } from '../core/landing.ts'
import type { Phase } from '../core/types.ts'
import { notYetTexts } from '../text/not-yet.ts'

/** Removes the agent's tree and branch where nothing is left in them, and says what stays and why. */
export function clearLanded($: EngineInterface, landing: Landing): Promise<Phase>
export function clearLanded(): Promise<Phase> {
  return Promise.resolve({ kind: 'stops', text: notYetTexts.step })
}
