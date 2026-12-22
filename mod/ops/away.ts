import type { EngineInterface } from 'claude-code'
import type { Operation } from '../core/types.ts'
import { notBuilt } from '../text/not-built.ts'

export function away(_$: EngineInterface): Operation {
  return {
    name: 'away',
    summary: 'Notes that the person is away, or that they are back',
    input: {
      type: 'object',
      properties: {},
      additionalProperties: false,
    },
    callers: ['coordinator'],
    changes: 'the work',
    handler: () => Promise.resolve({ kind: 'failed', text: notBuilt }),
    byHand: ['Write into byhand.md since when the person is away, or that they are back.'],
  }
}
