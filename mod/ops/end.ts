// Ends the session: what it no longer needs goes, and its record says when it ended.
import type { EngineInterface } from 'claude-code'
import type { Operation } from '../core/types.ts'
import { notYetTexts } from '../text/not-yet.ts'
import { noteByHand } from '../text/work.ts'

export function end($: EngineInterface): Operation
export function end(): Operation {
  return {
    name: 'end',
    summary: 'Ends the session and removes what it no longer needs',
    input: {
      type: 'object',
      properties: {},
      additionalProperties: false,
    },
    callers: ['coordinator'],
    changes: 'the work',
    handler: () => Promise.resolve({ kind: 'failed', text: notYetTexts.operation('end') }),
    byHand: [
      "Name each agent's tree that stands, and leave it.",
      "In work.json write the time into the session's end.",
      'Leave the working files in place, and name them for the person.',
      noteByHand,
    ],
  }
}
