// What a conversation is offered of orchestra's: its tools, which are for the main conversation alone, and the agent that
// checks. A plain chat gets neither, by the same flag (mod/io/offered.ts).
import type { EngineInterface, ToolOfferInput, ToolOfferResult } from 'claude-code'
import { isOffered } from '../io/offered.ts'

/** What `tool.offer` answers for a tool of orchestra's. `goOn` is asked only where the tool is offered. */
export async function answerToolOffer(
  $: EngineInterface,
  e: ToolOfferInput,
  goOn: (e: ToolOfferInput) => Promise<ToolOfferResult>,
): Promise<ToolOfferResult> {
  const answer = e.agentId === undefined && (await isOffered($)) ? await goOn(e) : { isOffered: false }
  // Without it a changed answer waits for a new conversation. Tools that come by name alone were seen to keep the prompt
  // cache: docs/platform.md, D15.
  return { ...answer, breakPromptCache: true }
}
