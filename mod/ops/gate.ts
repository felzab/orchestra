// The project's own check, run on what the work has made.
import type { EngineInterface } from 'claude-code'
import type { Answer, ToolForm } from '../core/types.ts'
import type { Work } from '../core/work.ts'

export const gateForm: ToolForm = {
  name: 'gate',
  summary: "Runs the project's own check on what the work has made",
  input: { type: 'object', properties: {}, additionalProperties: false },
}

/** Runs the command where the person allowed it, and writes the commit into `gateAt` where it passes. */
export function gate($: EngineInterface): Promise<Answer>
export function gate(): Promise<Answer> {
  return Promise.resolve({ isDone: false, text: '' })
}

/** Why the project's own check still has to run on this commit, in a sentence that says what to do, or `null` where it passed there and where the project has none. */
export function whyUngated($: EngineInterface, work: Work, commit: string | null): Promise<string | null>
export function whyUngated(): Promise<string | null> {
  return Promise.resolve(null)
}
