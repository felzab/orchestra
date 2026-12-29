// Claude Code's reminder to write a word to the person after some silent steps, which speaks against what
// the start's page says of what Claude writes to them while a work goes on.
import type { EngineInterface, PromptAttachmentInput } from 'claude-code'
import { findOwnWork } from '../io/store.ts'

/** Whether the reminder stays away: from the conversation that holds a work, never from an agent or a plain chat. */
export async function isReminderLeftOut($: EngineInterface, { agentId }: PromptAttachmentInput): Promise<boolean> {
  return agentId === undefined && (await findOwnWork($)) !== null
}
