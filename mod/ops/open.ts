import type { EngineInterface } from 'claude-code'
import { notBuilt } from '../core/built.ts'
import type { Call, Operation, Outcome } from '../core/types.ts'

export function open($: EngineInterface): Operation {
  return {
    name: 'open',
    summary: 'Makes a new work, or begins a planned session of one',
    input: {
      type: 'object',
      properties: {
        work: {
          type: 'string',
          minLength: 1,
          description: 'One to three words in lower-case letters and digits, joined by hyphens.',
        },
        kind: {
          enum: ['build', 'research', 'question', 'review', 'plan'],
          description: 'The sort of result asked for.',
        },
        request: {
          type: 'array',
          items: { type: 'string', minLength: 1 },
          minItems: 1,
          description: 'The request in the words of the person, one text for each sentence.',
        },
        way: { enum: ['small', 'full'], default: 'full', description: 'How the session works.' },
        wayReason: { type: 'string', description: 'Why it works that way.' },
        session: { type: 'string', description: 'The planned session to begin.' },
      },
      required: ['work'],
      additionalProperties: false,
    },
    callers: ['coordinator'],
    changes: 'the work',
    handler: (call) => run($, call),
    byHand: [
      "Make the work's folder in the data root, with work.json and request.md as docs/state.md describes them.",
      'For a planned session add its record to work.json and set its state in plan.json to running.',
      "Write this conversation into the folder's file in held/.",
    ],
  }
}

function run($: EngineInterface, call: Call): Promise<Outcome> {
  return notBuilt($, call)
}
