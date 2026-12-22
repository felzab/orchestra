// The reasons for which a landing is refused before it merges.
import type { EngineInterface } from 'claude-code'
import { StepFailed } from '../core/fault.ts'
import type { LandingCheck, LandingFacts, Refusal } from '../core/types.ts'
import { tellFault } from './sections.ts'

/** Asks every check in turn. One that breaks is skipped and logged, since a landing can be undone. */
export async function askChecks(
  $: EngineInterface,
  checks: readonly LandingCheck[],
  facts: LandingFacts,
): Promise<readonly Refusal[]> {
  const { scope, agent } = facts
  const refusals: Refusal[] = []
  for (const { name, isPassable, ask } of checks) {
    try {
      const reason = await ask(facts)
      if (reason !== null) refusals.push({ reason, instead: null, isPassable })
    } catch (error) {
      // Where Claude Code has given up on the call, the check was not answered, and nothing lands behind it.
      if (scope.signal.aborted) throw error
      const call = { caller: 'coordinator', agentId: null, input: { agent: agent.name } } as const
      await tellFault($, scope, new StepFailed(name, error), call, 'land')
    }
  }
  return refusals
}
