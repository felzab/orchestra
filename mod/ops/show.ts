// A page that puts decisions to the person.
import type { EngineInterface } from 'claude-code'
import type { Answer, JsonObject, ToolForm } from '../core/types.ts'

export const showForm: ToolForm = {
  name: 'show',
  summary: 'Puts questions or drafts to the person on a page',
  input: { type: 'object', properties: {}, additionalProperties: false },
}

export type ShowInput = JsonObject

/** Puts the questions on a page for the person, and answers with where it lies. */
export function show($: EngineInterface, input: ShowInput): Promise<Answer>
export function show(): Promise<Answer> {
  return Promise.resolve({ isDone: false, text: '' })
}
