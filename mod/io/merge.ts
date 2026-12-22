// The two merges of a landing. One that stops leaves the checkout and the agent's tree as they were.
import type { EngineInterface } from 'claude-code'
import type { Landing } from '../core/landing.ts'
import type { Phase } from '../core/types.ts'
import { notYetTexts } from '../text/not-yet.ts'

/** Merges the session's branch into the agent's, in the agent's tree. */
export function mergeInTree($: EngineInterface, landing: Landing): Promise<Phase>
export function mergeInTree(): Promise<Phase> {
  return Promise.resolve({ kind: 'stops', text: notYetTexts.step })
}

/** Merges the agent's branch into the session's, in the session's checkout, and gives the landing's commit. */
export function mergeLast($: EngineInterface, landing: Landing): Promise<Phase<{ readonly commit: string }>>
export function mergeLast(): Promise<Phase<{ readonly commit: string }>> {
  return Promise.resolve({ kind: 'stops', text: notYetTexts.step })
}
