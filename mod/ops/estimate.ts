import type { EngineInterface } from 'claude-code'
import type { Operation } from '../core/types.ts'
import { notBuilt } from '../text/not-built.ts'

export function estimate(_$: EngineInterface): Operation {
  return {
    name: 'estimate',
    summary: 'Says when the session is likely to end and what it takes of the week',
    input: {
      type: 'object',
      properties: {},
      additionalProperties: false,
    },
    callers: ['coordinator'],
    changes: 'nothing',
    handler: () => Promise.resolve({ kind: 'failed', text: notBuilt }),
    byHand: ['Say that there is no measured figure.'],
  }
}
