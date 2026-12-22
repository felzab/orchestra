import type { EngineInterface } from 'claude-code'
import type { Operation } from '../core/types.ts'
import { notBuilt } from '../text/not-built.ts'

export function amend(_$: EngineInterface): Operation {
  return {
    name: 'amend',
    summary: 'Records where what is built differs from what was planned',
    input: {
      type: 'object',
      properties: {},
      additionalProperties: false,
    },
    callers: ['coordinator'],
    changes: 'the work',
    handler: () => Promise.resolve({ kind: 'failed', text: notBuilt }),
    byHand: ['Write each requirement with what was planned, what is built and why into byhand.md.'],
  }
}
