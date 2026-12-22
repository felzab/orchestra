import type { EngineInterface } from 'claude-code'
import type { Operation } from '../core/types.ts'
import { notBuilt } from '../text/not-built.ts'

export function prove(_$: EngineInterface): Operation {
  return {
    name: 'prove',
    summary: 'Sets the evidence for one requirement or for several',
    input: {
      type: 'object',
      properties: {},
      additionalProperties: false,
    },
    callers: ['coordinator'],
    changes: 'the work',
    handler: () => Promise.resolve({ kind: 'failed', text: notBuilt }),
    byHand: ['Write each requirement with its proof, what the proof gave and the commit it ran on into byhand.md.'],
  }
}
