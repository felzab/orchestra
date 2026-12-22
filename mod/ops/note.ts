import type { EngineInterface } from 'claude-code'
import type { Operation } from '../core/types.ts'
import { notBuilt } from '../text/not-built.ts'

export function note(_$: EngineInterface): Operation {
  return {
    name: 'note',
    summary: 'Files one entry for the note of the session, at the moment a thing happens',
    input: {
      type: 'object',
      properties: {},
      additionalProperties: false,
    },
    callers: ['coordinator'],
    changes: 'the work',
    handler: () => Promise.resolve({ kind: 'failed', text: notBuilt }),
    byHand: ['Write the entry, with its kind and the time, into byhand.md.'],
  }
}
