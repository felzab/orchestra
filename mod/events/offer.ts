// The answer to `tool.offer` for the tools of orchestra's.
import type { ToolOfferResult } from 'claude-code'

/** What `tool.offer` answers for a tool of orchestra's. `beneath` is asked only where the tool is offered. */
export async function answerToolOffer(
  offered: boolean,
  beneath: () => Promise<ToolOfferResult>,
): Promise<ToolOfferResult> {
  const answer = offered ? await beneath() : { isOffered: false }
  // Without it a changed answer waits for a new conversation. Tools that come by name alone were seen to keep the prompt
  // cache: docs/platform.md, D15.
  return { ...answer, breakPromptCache: true }
}
