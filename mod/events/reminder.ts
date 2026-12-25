// Claude Code's reminder to write a word to the person after some silent steps, which speaks against the rule of
// guide/coordinator.md on what Claude writes to them while a work goes on.
import type { EngineInterface, PromptAttachmentInput } from 'claude-code'
import { workToLose } from './holder.ts'

/** Whether the reminder stays away: from the conversation that holds a work, never from an agent or a plain chat. */
export async function isReminderLeftOut($: EngineInterface, { agentId }: PromptAttachmentInput): Promise<boolean> {
  return agentId === undefined && (await workToLose($)) !== null
}
