import type { EngineInterface } from 'claude-code'
import type { Operation } from '../core/types.ts'
import { notBuilt } from '../text/not-built.ts'

export function rule(_$: EngineInterface): Operation {
  return {
    name: 'rule',
    summary: 'Records what the person decided, in their words',
    input: {
      type: 'object',
      properties: {},
      additionalProperties: false,
    },
    callers: ['coordinator'],
    changes: 'the work',
    handler: () => Promise.resolve({ kind: 'failed', text: notBuilt }),
    byHand: ["Write the person's words into byhand.md, with what they hold for."],
  }
}
