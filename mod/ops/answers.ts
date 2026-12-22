import type { EngineInterface } from 'claude-code'
import type { Operation } from '../core/types.ts'
import { notBuilt } from '../text/not-built.ts'

export function answers(_$: EngineInterface): Operation {
  return {
    name: 'answers',
    summary: 'Records the answers the person gave on a page',
    input: {
      type: 'object',
      properties: {},
      additionalProperties: false,
    },
    callers: ['coordinator'],
    changes: 'the work',
    handler: () => Promise.resolve({ kind: 'failed', text: notBuilt }),
    byHand: ["Write each item's number and its answer into byhand.md."],
  }
}
