import type { EngineInterface } from 'claude-code'
import type { Operation } from '../core/types.ts'
import { notBuilt } from '../text/not-built.ts'

export function planShow(_$: EngineInterface): Operation {
  return {
    name: 'plan-show',
    summary: 'Prints the plan with the state of each requirement',
    input: {
      type: 'object',
      properties: {},
      additionalProperties: false,
    },
    callers: ['coordinator'],
    changes: 'nothing',
    handler: () => Promise.resolve({ kind: 'failed', text: notBuilt }),
    byHand: ["Read plan.json in the work's folder."],
  }
}
