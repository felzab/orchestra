// What an agent's requests took so far and how long its conversation is, by Claude Code's own count.
import type { EngineInterface } from 'claude-code'
import { findListed } from './agents.ts'

/**
 * The agent's use, which weighs each token by its price, and the tokens of its conversation, or none of a figure that Claude
 * Code does not name. It is asked at the agent's end, since the list drops an agent soon after. It throws nothing, since that
 * end is to be recorded all the same.
 */
export async function useOf($: EngineInterface, agentId: string): Promise<{ readonly use?: number; readonly tokens?: number }> {
  const agent = await findListed($, agentId).catch(() => undefined)
  const { cost, tokenCount = 0 } = agent ?? {}
  return { ...(cost === undefined ? {} : { use: cost.usd }), ...(tokenCount === 0 ? {} : { tokens: tokenCount }) }
}
