import type { EngineInterface } from 'claude-code'
import type { Operation } from '../core/types.ts'
import { notBuilt } from '../text/not-built.ts'

export function show(_$: EngineInterface): Operation {
  return {
    name: 'show',
    summary: 'Puts decisions to the person on a page',
    input: {
      type: 'object',
      properties: {},
      additionalProperties: false,
    },
    callers: ['coordinator'],
    changes: 'the work',
    handler: () => Promise.resolve({ kind: 'failed', text: notBuilt }),
    byHand: ['Ask the person in the conversation, with every option and what speaks for it.'],
  }
}
