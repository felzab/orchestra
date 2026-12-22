// Runs the project's own check on what has landed.
import type { EngineInterface } from 'claude-code'
import type { Operation } from '../core/types.ts'
import { notYetTexts } from '../text/not-yet.ts'
import { noteByHand } from '../text/work.ts'

export function gate($: EngineInterface): Operation
export function gate(): Operation {
  return {
    name: 'gate',
    summary: "Runs the project's own check on the merged result",
    input: {
      type: 'object',
      properties: {},
      additionalProperties: false,
    },
    callers: ['coordinator'],
    changes: 'the work',
    handler: () => Promise.resolve({ kind: 'failed', text: notYetTexts.operation('gate') }),
    byHand: ["Run the command of the entry gate in the session's checkout, and read its exit code.", noteByHand],
  }
}
