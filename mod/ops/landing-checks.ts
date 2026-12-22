// The reasons for which a landing is refused before it merges.
import type { EngineInterface } from 'claude-code'
import type { LandingCheck, LandingFacts, Refusal } from '../core/types.ts'
import { notYetTexts } from '../text/not-yet.ts'

/** Asks every check. One that breaks is skipped and logged, since a landing can be undone. */
export function askChecks(
  $: EngineInterface,
  checks: readonly LandingCheck[],
  facts: LandingFacts,
): Promise<readonly Refusal[]>
export function askChecks(): Promise<readonly Refusal[]> {
  // Nothing lands unchecked until the checks are asked.
  return Promise.resolve([{ reason: notYetTexts.step, instead: null, isPassable: false }])
}
