import type { EngineInterface } from 'claude-code'
import { notBuilt } from '../core/built.ts'
import type { Call, Operation, Outcome } from '../core/types.ts'

export function checked($: EngineInterface): Operation {
  return {
    name: 'checked',
    summary: 'Lets the rules refuse again',
    input: {
      type: 'object',
      properties: {},
      additionalProperties: false,
    },
    callers: ['person'],
    changes: 'the work',
    handler: (call) => run($, call),
    byHand: ['This is never done by Claude. The person sets the field unchecked of the session in work.json to false.'],
  }
}

function run($: EngineInterface, call: Call): Promise<Outcome> {
  return notBuilt($, call)
}
