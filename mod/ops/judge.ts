import type { EngineInterface } from 'claude-code'
import type { Operation } from '../core/types.ts'
import { notBuilt } from '../text/not-built.ts'

export function judge(_$: EngineInterface): Operation {
  return {
    name: 'judge',
    summary: 'Records whether the report of an agent is accepted or sent back',
    input: {
      type: 'object',
      properties: {},
      additionalProperties: false,
    },
    callers: ['coordinator'],
    changes: 'the work',
    handler: () => Promise.resolve({ kind: 'failed', text: notBuilt }),
    byHand: ['Write the name of the agent and the judgement, with its reason, into byhand.md.'],
  }
}
