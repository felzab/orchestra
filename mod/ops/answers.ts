// What the person answered on a page.
import type { EngineInterface } from 'claude-code'
import type { Answer, JsonObject, ToolForm } from '../core/types.ts'

export const answersForm: ToolForm = {
  name: 'answers',
  summary: 'Records the answers a page gave back',
  input: { type: 'object', properties: {}, additionalProperties: false },
}

export type AnswersInput = JsonObject

/** Records what the person answered on a page. */
export function answers($: EngineInterface, input: AnswersInput): Promise<Answer>
export function answers(): Promise<Answer> {
  return Promise.resolve({ isDone: false, text: '' })
}
