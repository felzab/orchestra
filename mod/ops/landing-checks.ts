// The reasons for which a landing is refused before it merges.
import type { EngineInterface } from 'claude-code'
import { StepFailed } from '../core/fault.ts'
import type { LandingCheck, LandingFacts, Refusal } from '../core/types.ts'
import { commandStrings } from '../text/commands.ts'
import { tellFault } from './sections.ts'

/**
 * Asks every check in turn. One that breaks is skipped and logged, since a landing can be undone, and `notes`, the call's,
 * says so in front of the answer.
 */
export async function askChecks(
  $: EngineInterface,
  checks: readonly LandingCheck[],
  facts: LandingFacts,
  notes: string[],
): Promise<readonly Refusal[]> {
  const refusals: Refusal[] = []
  for (const { name, isPassable, ask } of checks) {
    try {
      const reason = await ask(facts)
      if (reason !== null) refusals.push({ reason, instead: null, isPassable })
    } catch (error) {
      // Where Claude Code has given up on the call, the check was not answered, and nothing lands behind it.
      if (facts.scope.signal.aborted) throw error
      notes.push(commandStrings.checkSkipped(name, await tellBroken($, facts, name, error)))
    }
  }
  return refusals
}

/** Records that the check of this name broke, and gives the fault's sentence. */
export function tellBroken(
  $: EngineInterface,
  { scope, agent }: Pick<LandingFacts, 'scope' | 'agent'>,
  name: string,
  error: unknown,
): Promise<string> {
  const call = { caller: 'coordinator', agentId: null, input: { agent: agent.name } } as const
  return tellFault($, scope, new StepFailed(name, error), call, 'land')
}
