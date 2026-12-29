// The settings, and the set-up's questions.
import type { EngineInterface } from 'claude-code'
import type { Answer, JsonObject, ToolForm } from '../core/types.ts'

export const configForm: ToolForm = {
  name: 'config',
  summary: 'Shows the settings, changes one, or asks the questions of the set-up',
  input: { type: 'object', properties: {}, additionalProperties: false },
}

export type ConfigInput = JsonObject

/** Changes what the call sets, for good or with a word of the person's for this work alone, and lists what is in force. */
export function config($: EngineInterface, input: ConfigInput): Promise<Answer>
export function config(): Promise<Answer> {
  return Promise.resolve({ isDone: false, text: '' })
}
