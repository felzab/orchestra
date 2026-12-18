import type { EngineInterface } from 'claude-code'
import type { Call, Operation, Outcome } from '../core/types.ts'
import { switchChecks } from './unchecked.ts'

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
    handler: (call) => runChecked($, call),
    byHand: ['This is never done by Claude. The person sets the field unchecked of the session in work.json to false.'],
  }
}

function runChecked($: EngineInterface, call: Call): Promise<Outcome> {
  return switchChecks($, call, 'checked')
}
