import type { EngineInterface } from 'claude-code'

/** Adds a line to the conversation, or to that of the agent of this id, which the model reads and the person is not shown. */
export function tellModel($: EngineInterface, text: string, agentId?: string): ReturnType<EngineInterface['session']['append']> {
  const message = { type: 'user' as const, content: [{ type: 'text' as const, text }] }
  return $.session.append(agentId === undefined ? { message } : { message, agentId })
}
