import type { EngineInterface } from 'claude-code'

/** Adds a line to the conversation, which the model reads and the person is not shown. */
export function tellModel($: EngineInterface, text: string): ReturnType<EngineInterface['session']['append']> {
  return $.session.append({ message: { type: 'user', content: [{ type: 'text', text }] } })
}
