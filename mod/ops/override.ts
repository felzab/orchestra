import type { EngineInterface } from 'claude-code'
import { notBuilt } from '../core/built.ts'
import type { Call, Operation, Outcome } from '../core/types.ts'

export function override($: EngineInterface): Operation {
  return {
    name: 'override',
    summary: 'Passes the next refusal by rule, once',
    input: {
      type: 'object',
      properties: {
        reason: { type: 'string', minLength: 1, description: 'Why the refusal is passed. It goes into the log.' },
      },
      required: ['reason'],
      additionalProperties: false,
    },
    callers: ['coordinator'],
    changes: 'the work',
    handler: (call) => run($, call),
    byHand: ['A refusal by rule stays a refusal: ask the person.'],
  }
}

function run($: EngineInterface, call: Call): Promise<Outcome> {
  return notBuilt($, call)
}
