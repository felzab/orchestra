import type { EngineInterface } from 'claude-code'
import { notBuilt } from '../core/built.ts'
import type { Call, Operation, Outcome } from '../core/types.ts'

export function doctor($: EngineInterface): Operation {
  return {
    name: 'doctor',
    summary: 'Tests that orchestra can keep its files on this computer',
    input: {
      type: 'object',
      properties: {},
      additionalProperties: false,
    },
    callers: ['coordinator'],
    changes: 'nothing',
    handler: (call) => run($, call),
    byHand: [
      'Read the state files that docs/state.md names.',
      'Write a file in the cache folder and rename it over another, to see that the disk lets you.',
    ],
  }
}

function run($: EngineInterface, call: Call): Promise<Outcome> {
  return notBuilt($, call)
}
