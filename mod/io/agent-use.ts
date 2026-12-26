// What an agent's requests took so far, by Claude Code's own count, which weighs each token by its price.
import type { EngineInterface } from 'claude-code'

/**
 * The agent's use as a change of its record, or none where Claude Code names no figure. It throws nothing, since the end
 * of an agent is to be recorded all the same.
 */
export async function useOf($: EngineInterface, agentId: string): Promise<{ readonly use?: number }> {
  const listed = await $.agent.list().catch(() => [])
  const cost = listed.find(({ id }) => id === agentId)?.cost
  return cost === undefined ? {} : { use: cost.usd }
}
