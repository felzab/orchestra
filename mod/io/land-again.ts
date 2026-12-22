// A landing that a crash or a stop cut short.
import type { EngineInterface } from 'claude-code'
import type { Landing } from '../core/landing.ts'
import type { Phase } from '../core/types.ts'
import { notYetTexts } from '../text/not-yet.ts'

/** Clears what an earlier call left open, and gives its commit where that call had merged already. */
export function findOpenLanding(
  $: EngineInterface,
  landing: Landing,
): Promise<Phase<{ readonly commit: string | null }>>
export function findOpenLanding(): Promise<Phase<{ readonly commit: string | null }>> {
  return Promise.resolve({ kind: 'stops', text: notYetTexts.step })
}
