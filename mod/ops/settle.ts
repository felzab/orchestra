import type { EngineInterface } from 'claude-code'
import type { Operation } from '../core/types.ts'
import { notBuilt } from '../text/not-built.ts'

export function settle(_$: EngineInterface): Operation {
  return {
    name: 'settle',
    summary: 'Says what becomes of an entry of the ledger, or opens one',
    input: {
      type: 'object',
      properties: {},
      additionalProperties: false,
    },
    callers: ['coordinator'],
    changes: 'the work',
    handler: () => Promise.resolve({ kind: 'failed', text: notBuilt }),
    byHand: ["Write the entry's id with what became of it, or the new entry, into byhand.md."],
  }
}
